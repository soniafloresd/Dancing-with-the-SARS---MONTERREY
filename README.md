# AQUA PULSE

**The Hidden History of Monterrey's Water Crisis**

Proyecto NASA Space Apps 2026. Repositorio original: **Dancing-with-the-SARS---MONTERREY**. Esta integración conserva tanto el commit inicial del repositorio como el historial de la demo local WaterPulse NL. La evolución hacia AQUA PULSE se realiza por hitos comprobables; no se presentan funciones pendientes como terminadas.

## La Boca in 2022 · La Boca en 2022

**EN** · With Node 24, run `npm ci` and `npm start`. [Explore La Boca](http://127.0.0.1:4173/?lang=en) and drag across January and July. The estimated surface shrank by 68% using the published settings. Select **Test the threshold** to see why that percentage depends on the method. Compare November, then use **Learn** for a five-step investigation or **Research** to audit and download both observations.

**ES** · Con Node 24, ejecuta `npm ci` y `npm start`. [Explora La Boca](http://127.0.0.1:4173/?lang=es) y desliza el separador entre enero y julio. La superficie estimada disminuyó 68% con la configuración publicada. Elige **Probar el umbral** para ver cuánto cambia el resultado. Compara noviembre y abre **Aprender** para la guía de cinco pasos o **Investigar** para verificar y descargar la evidencia. El [observatorio completo](http://127.0.0.1:4173/aqua.html) conserva las funciones avanzadas en español.

[Audit and results](docs/inquiry.md) · [Explorer and testing](docs/explorer.md) · [Classroom protocol](docs/classroom.md) · [Replay the three measurements](docs/replay.md) · [NASA products and rainfall](docs/nasa-products.md) · [CMR queries](docs/nasa.md)

The remaining entries are historical project notes. Use the linked reports above for current capabilities and limitations.

## El agua bajo nuestros pies · 15 noviembre 2026

Nuevo acceso visible al inicio y sección `#subsuelo`: mapa interactivo de los **23 acuíferos de Nuevo León** con cartografía oficial CONAGUA de 2023. El acuífero **Área Metropolitana de Monterrey (1906)** se selecciona al abrir. Sus límites conservan los vértices originales; la imagen óptica local de 4 noviembre 2026 es únicamente referencia de superficie.

Se muestran disponibilidad media anual, recarga, descarga natural comprometida y extracción considerada, con unidades **hm³/año**, fecha de publicación y fuente. El balance publicado de 1906 es **−12.385534 hm³/año**; el déficit administrativo no representa el agua físicamente almacenada. La publicación DOF de 9 noviembre 2023, el estudio de 2024 y el corte REPDA de 30 diciembre 2022 permanecen diferenciados.

«¿Qué nos dice el radar?» explica InSAR sin atribuirle detección directa de agua profunda. Se encontraron productos OPERA DISP-S1 catalogados sobre Monterrey, pero la descarga numérica requiere acceso Earthdata y su calidad local aún no se ha validado: no se muestra una capa de deformación. «Potencial de recarga — exploratorio» permanece deshabilitado, con los datos y metodología pendientes explícitos.

Consulta [fuentes y transformación](docs/groundwater-sources.md), [revisión científica](docs/groundwater-scientific-qa.md) y [verificación de la función](docs/groundwater-validation.md). Pasan **148/148 pruebas Node**, **27/27 Python** y la compilación. Chrome confirmó el contenido cargado; capturas, consola y revisión visual móvil siguen pendientes por fallos de las herramientas. Se conserva el stack y las funciones de presas, ciudad, pronóstico y recomendaciones.

## Correcciones finales de UX y datos · 15 noviembre 2026

Dos accesos principales: **¿Cómo ha cambiado nuestra agua?** y **Una ciudad que crece necesita más agua**. Navegación **Explorar / Entender / Predecir / Actuar**. La vista principal de presas ofrece una sola experiencia radar, sin el selector «Qué quieres ver». Otras fuentes permanecen en las herramientas avanzadas. Cada fuente ofrece únicamente fechas reales de la presa seleccionada: Sentinel-1, NISAR, épocas GHSL o almacenamiento oficial. Se eliminó el calendario arbitrario; 1995 solo se puede elegir en GHSL. Play recorre observaciones reales y se detiene en la última. Una clasificación rechazada muestra su radar original, sin inventar área de agua. La gráfica de almacenamiento ofrece únicamente años y períodos con registros de las series visibles.

La comparación urbana superpone GHSL al 65% sobre Sentinel-2 de fecha explícita, en el mismo rectángulo. El nuevo módulo de población utiliza cuatro censos INEGI del **municipio de Monterrey** (1990, 2000, 2010, 2020). Su demanda doméstica aplica un supuesto editable, inicialmente 100 L/persona/día; no es consumo histórico observado ni demanda total. [Fuentes y cálculo](docs/demand-sources.md). Los consejos agrícolas ofrecen mantenimiento del riego y programación condicionada al cultivo, sistema y vigencia de la lluvia disponible.

Se mantienen la comparación avanzada cerrada al final, los escenarios desde el último registro oficial, JavaScript, Leaflet y todos los datos científicos originales. No se añadieron dependencias.

El archivo oficial ahora incluye **126 registros**, con las tres observaciones SADM del **3 de noviembre de 2026** añadidas a las 123 anteriores. Se volvió a consultar la fuente gubernamental el 15 de noviembre. La **predicción base** presenta un resultado numérico a 30/60/90 días desde ese registro: aplica persistencia, manteniendo el último volumen observado. Se distingue de los escenarios históricos y no es una predicción hidrológica operativa validada. El Cuchillo advierte del trasvase anunciado por CONAGUA, sin restar una cantidad cuya ejecución no está verificada. [Fuentes y alcance de la predicción](docs/forecast-official-update.md).

**Verificado:** 134/134 pruebas Node, 27/27 Python y compilación. Chrome cargó la versión final y su árbol de accesibilidad confirmó los accesos, el selector adicional oculto, los años disponibles y la predicción oficial. Cambiar el supuesto doméstico de 100 a 150 L actualizó el resultado de 41.72 a 62.58 hm³/año en Chrome. **Pendiente:** capturas nuevas, comprobación visual completa móvil/escritorio y consola real. Playwright devuelve `spawn EPERM`; la captura nativa y el control por coordenadas fallan. Las capturas de `artifacts/ux-rescue` corresponden a la versión anterior. Consulta la [matriz final y evidencia de pruebas](docs/ux-final-validation.md) y el [recorrido de presentación](docs/FINAL-DEMO.md).

El contenido de las secciones siguientes documenta la versión anterior y se conserva como historial. Para el comportamiento actual, prevalece este apartado y su matriz de aceptación.

## AQUA PULSE · versión 2 — 15 noviembre 2026

Rescate de interfaz y mapa publicado en [`8d72cf3`](https://github.com/soniafloresd/Dancing-with-the-SARS---MONTERREY/commit/8d72cf3aedce66841854e98495bfec430eac1e03): revisión visual real, 94 pruebas Node, 27 Python y compilación aprobadas.

La ruta principal sirve el observatorio con una entrada ciudadana: **¿Cómo está el agua?, ¿Cómo cambió la ciudad?, ¿Qué podría pasar? y ¿Qué puedo hacer?** La vista inicial explora **2022**, con La Boca seleccionada, el volumen oficial y su fecha visibles. **Ver datos recientes** lleva a 2026. El catálogo original sigue disponible en `/index.html`, sin eliminar su código ni su historial.

- Mapa Leaflet de las tres presas con agua candidata vectorial sobre contexto satelital fechado. **Ver imagen radar original** abre una imagen secundaria con procedencia y calidad; el radar gris no se superpone al mapa principal. Los límites experimentales permanecen visibles.
- 30 observaciones reales Sentinel-1 RTC de las tres presas, en diez fechas seleccionadas entre noviembre de 2015 y noviembre de 2026: 24 áreas candidatas experimentales y seis clasificaciones rechazadas. Los rechazos conservan el radar y la evidencia, con área `null` y sin máscara de agua aceptada en el mapa. Las nueve observaciones originales de 2022 permanecen intactas.
- Línea temporal global con selección de año desde 1975, mes y fecha concreta, reproducción y comparador antes/después. Consultar una fecha no crea una observación: cada capa conserva su fecha real y señala la evidencia anterior o ausente. No se interpolan máscaras ni se reconstruyen polígonos a partir del volumen.
- 123 registros oficiales de almacenamiento en hm³, 41 por presa: 111 observados y 12 estimaciones oficiales señaladas. Seis fuentes CONAGUA/SMN, SADM y Gobierno de Nuevo León, con periodos discontinuos entre octubre de 2021 y el 12 de octubre de 2026. La suma de las tres presas exige fecha y precisión temporal compatibles.
- Cuatro recortes Sentinel-2 de contexto, con fecha propia de 2026, y seis épocas GHSL: 1975, 1980, 1985, 1990, 1995 y 2020. GHSL estima superficie construida en un rectángulo fijo; faltan cuatro épocas, que permanecen visibles como huecos. El fondo óptico no representa la fecha histórica del radar.
- Tres vistas previas oficiales NISAR GCOV en color, descargadas de NASA GIBS: Cerro Prieto y El Cuchillo, 30 octubre 2026; La Boca, 6 noviembre 2026. La fecha efectiva se verificó contra cabeceras GIBS y metadatos CMR. Son visualizaciones de radar real, **sin área derivada**; su modo temporal está separado de Sentinel-1.
- Catálogo NISAR auténtico con madurez separada. Los productos de origen de estas tres vistas pertenecen a la colección validada; eso no valida una clasificación propia. El procesamiento numérico de HDF5 sigue pendiente de acceso Earthdata; **NISAR no observó la sequía de 2022**.

- Exploración multivariable en una sola gráfica dentro de ese módulo: inicia con agua y lluvia de 2022 y ofrece los presets **Agua y lluvia**, **Clima y sequía** y **Urbanización y agua**, con un máximo de cuatro series. El índice 0–100 permite comparar patrones; las unidades originales comparten eje solo cuando son compatibles. Cada punto conserva valor, unidad, fecha, calidad y fuente. Los 1,836 registros ERA5 de periodos de 2022/2024 son reanálisis modelado, no estaciones ni promedios de cuenca; una relación visual no demuestra causalidad.
- Módulo **Pronóstico** con persistencia y escenarios exploratorios de 30/60/90 días basados en percentiles P25/P75 de cambios mensuales históricos. No es una regresión ni un pronóstico hidrológico operativo: la lluvia y el área SAR no se convierten en volumen. El contexto meteorológico NOAA GFS a 16 días y la referencia ERA5 2015–2024 conservan sus fechas propias.
- **Actuar** ofrece consejos con fuentes para los perfiles Ciudadanía y Agricultura. Son reglas educativas relacionadas con el escenario y el contexto disponible; no anuncian cortes de agua, asignaciones de riego ni instrucciones personalizadas de una autoridad.

Dynamic World, DENUE y cuatro épocas GHSL siguen pendientes por causas documentadas. El [estado de la versión 2](docs/iteration2-validation.md) separa datos incluidos, comprobaciones y bloqueos.

El rescate de interfaz añade divulgación progresiva mediante **Herramientas avanzadas**, sin ocultar la gráfica multivariable en la vista básica. En móvil, las tres presas forman una fila compacta con volumen y fecha propios y el acceso **Explorar el mapa** permanece visible. La vista de ciudad conserva su contexto al cambiar el calendario; sus controles de capa sustituyen a los del agua. GHSL muestra carga, error y reintento, con protección frente a respuestas de una época anterior. El [registro de UX](docs/ux-rescue-validation.md) documenta los cambios y las capturas reales.

El contexto óptico de El Cuchillo se amplió para cubrir todos sus recortes SAR publicados, incluida la parte sur de la presa. Procede de la **misma escena Sentinel-2 del 20 de septiembre de 2026**; el archivo y los metadatos originales permanecen intactos. La ampliación no cambia las observaciones SAR, los registros hidrológicos ni los escenarios. [Procedencia y comprobaciones del mapa](docs/map-rescue.md).

### Ejecutar y comprobar

Usa **Node.js 24** (probado con 24.19). En este equipo:

```powershell
Set-Location 'C:\Users\Windows 10\Documents\Codex\waterpulse-nl'
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Abre **http://127.0.0.1:4173/**. Si el servidor ya está iniciado, basta abrir la dirección. El contenido de `dist/` se genera para Vercel; `npm start` sirve directamente los archivos fuente y la API local.

Para una demo sin Internet, elige **Solo capas locales** como fondo del mapa. Las imágenes Sentinel-2, radar, máscaras, GHSL, la gráfica y el catálogo guardado están en el proyecto. Las teselas NASA GIBS/OpenStreetMap y la actualización CMR requieren conexión; no se precargan teselas OSM.

El [respaldo de presentación](http://127.0.0.1:4173/backup.html) conserva el **video V1** de 114 segundos y ocho láminas con datos reales. Es un recorrido de evidencia, no una grabación de la interfaz. No contiene la ampliación SAR, las épocas GHSL adicionales, los escenarios ni los consejos de V2; tampoco incluye las imágenes NISAR. Consulta [DEMO.md](docs/DEMO.md) y [PITCH.md](docs/PITCH.md) para distinguir el recorrido actual del respaldo.

### Arquitectura y reproducción

| Componente | Implementación |
|---|---|
| Interfaz | `public/aqua.html`, `aqua.css`, `aqua-iteration2.css`, `aqua-rescue.css`, módulos `aqua*.mjs`; HTML/CSS/JavaScript sin framework |
| Mapa | Leaflet 1.9.4, GeoJSON y PNG/WebP pequeños en EPSG:4326 |
| Servidor local | `src/server.mjs`, Node HTTP; escucha solo en 127.0.0.1 |
| Catálogo NISAR | NASA CMR/ASF, snapshots originales en `data/` |
| Procesamiento | Python en `processing/sar/` y `processing/urban/`; Node en `processing/hydrology/` y `processing/forecast/` |
| Escenarios y consejos | `public/aqua-forecast.mjs`, `public/aqua-advisory.mjs`; reglas locales, sin API de IA |
| Contrato | [DATA_CONTRACT.md](docs/DATA_CONTRACT.md), índices con fuentes, fechas, unidades, calidad y URL |
| Vercel | `npm run build` → `dist/`; funciones Node en `api/`; configuración en `vercel.json` |

La aplicación consume resultados ya procesados. No descarga HDF5 NISAR completos en el navegador. Consulta los README de [SAR](processing/sar/README.md), [hidrología](processing/hydrology/README.md), [urbanización](processing/urban/README.md) y [escenarios](processing/forecast/README.md), además de las [reglas de consejos](docs/advisory.md), para fuentes y reproducción.

### Reglas científicas de esta entrega

**Área no es volumen.** Las máscaras SAR estiman agua candidata en km²; el almacenamiento oficial está en hm³. No calculamos porcentajes usando capacidades inconsistentes. Las máscaras no son una cartografía validada: su metodología y diagnósticos se conservan por observación. La resolución nativa Sentinel-1 (~20 × 22 m) se distingue del espaciado de su rejilla de 10 m.

La serie hidrológica es parcial. Los CSV históricos SIH quedaron bloqueados por el proveedor; se recuperaron tablas oficiales alternativas. Tres anexos se consultaron mediante texto indexado de sus documentos oficiales y se identifica esa limitación, sin afirmar revisión visual de esos PDF. Los cortes diarios CONAGUA/SMN de junio 2024 y CONAGUA/SADM de enero 2022/2023 se contrastaron con PDF descargado y renderizado. Los meses sin día conocido conservan formato `YYYY-MM`; no se inventa una fecha diaria.

GHSL representa superficie construida estimada en `[-100.60,25.50,-100.00,26.00]`, no el límite oficial del área metropolitana ni actividad industrial. Sus seis años son épocas nominales del modelo. Las relaciones visuales entre variables no demuestran causalidad.

Los escenarios mantienen la última base oficial observada anterior al corte elegido, o le aplican un cambio mensual histórico P25/P75 escalado por `días/30`, con límite inferior cero. Excluyen estimaciones oficiales y saltos entre meses ausentes. Los percentiles no son probabilidades ni intervalos de confianza. Hay diagnósticos retrospectivos a uno, dos y tres meses nominales, pero **cero pares de validación a 30/60/90 días exactos**. No se modelan operación, aportaciones, extracciones ni capacidad máxima.

### Bloqueos documentados

- **Dynamic World:** la API oficial devolvió HTTP 401 sin autenticación. No se publicó una exportación científica, máscara o serie numérica; requiere un proyecto Earth Engine autorizado y una exportación verificada.
- **DENUE:** el procesamiento está desactivado antes de descargar. Falta un manifiesto que vincule edición y fecha de publicación verificadas con el SHA-256 del archivo real; la URL mutable no prueba la edición.
- **GHSL 2000/2005/2010/2015:** faltan por timeouts y errores HTTP del servidor oficial JRC. No hay interpolaciones sustitutas.
- **NISAR científico:** las vistas RGB ya están incluidas, pero leer y analizar covarianzas científicas requiere acceso Earthdata normal y controles específicos del sensor.

### Preparación de Vercel

Importa este repositorio, selecciona Node.js 24 y deja que `vercel.json` defina instalación, compilación y salida. No se necesitan variables secretas para el MVP. Las funciones de catálogo conservan el snapshot cuando falla NASA CMR y no escriben en el sistema de archivos de producción. La configuración sigue la [documentación de Vercel](https://vercel.com/docs/project-configuration/vercel-json). No se ha realizado todavía un despliegue externo de AQUA PULSE.

### Estado de verificación

El cierre anterior de V2 registró **80/80 pruebas Node y 26/26 pruebas Python aprobadas**, además de `npm run build`. Las 16 pruebas SAR forman parte del control Python; también se comprobó la preservación íntegra de los 45 archivos de las nueve observaciones de 2022. El rescate de interfaz no reprocesa ni modifica esos datos.

La matriz de Chrome aislado con Playwright, autorizada por el usuario, pasó de nuevo después de la corrección del radar secundario y la ampliación del contexto óptico. El [informe final de navegador](artifacts/ux-rescue/browser-report.json) registra `passed: true` el **15 de noviembre de 2026 a las 13:02:57 UTC**. No hubo excepciones de página ni errores de red o consola durante la operación normal. Los tres HTTP 503 y sus mensajes de consola fueron provocados para comprobar los dos reintentos automáticos y la recuperación manual de GHSL. Los cinco anchos —1440, 1024, 768, 390 y 320 px— no presentaron desbordamiento horizontal del documento.

Las capturas finales se inspeccionaron, incluidas [antes del mapa](artifacts/ux-rescue/before-map-desktop.png), [después del mapa](artifacts/ux-rescue/after-map-desktop.png), [gráfica de escritorio](artifacts/ux-rescue/after-chart-desktop.png), [entrada móvil](artifacts/ux-rescue/after-mobile.png) y [mapa móvil](artifacts/ux-rescue/after-map-mobile.png). Esto supera la limitación de captura de la revisión anterior; no constituye validación científica de las capas ni una auditoría completa de accesibilidad.

El cierre registra **94/94 pruebas Node, 27/27 Python y `npm run build` aprobados**. Incluye seis pruebas del mapa con Leaflet real, la retirada de imágenes GHSL antes de eliminar sus listeners y una regresión del radar secundario al cambiar a 1975 que falló antes de la corrección y pasó después. La nueva prueba Python verifica escena y fecha originales, cobertura, transparencia y hashes del contexto ampliado de El Cuchillo. El [registro de UX](docs/ux-rescue-validation.md) conserva el detalle del cierre. La decodificación, duración, dimensiones y hashes del MP4 corresponden al respaldo V1 conservado.

El primer push seguro está en [`a9ebe03`](https://github.com/soniafloresd/Dancing-with-the-SARS---MONTERREY/commit/a9ebe03db43098944ee85193ddc9cea003cde834), que integra ambos historiales. Los avances posteriores se publican sin force push. El MVP se publicó en [`dcc5d29`](https://github.com/soniafloresd/Dancing-with-the-SARS---MONTERREY/commit/dcc5d2972e0d938d851e7254de70160cc1e39cca). El acceso Git autenticado funciona, pero la API anónima de GitHub devuelve 404 para el repositorio (15 noviembre 2026): el acceso público no está verificado. Revisar la visibilidad desde la cuenta propietaria antes de compartirlo con jueces; no se han modificado sus permisos.

---

## Documentación preservada de la demo inicial

El apartado siguiente describe el catálogo original, anterior a la integración del MVP. Las limitaciones de clasificación allí mencionadas corresponden a NISAR y a esa primera entrega; el procesamiento Sentinel-1 del MVP está descrito arriba.

## Demo existente: WaterPulse NL

Explorador local de observaciones NISAR GCOV para Cerro Prieto, La Boca y El Cuchillo. Incluye datos reales consultados en NASA CMR/ASF el 14 de noviembre de 2026, hora de México (15 de noviembre UTC). Esta versión verifica disponibilidad, madurez y huellas; el procesamiento de píxeles de agua sigue pendiente.

## Abrir

Necesitas Node.js 22 o superior. Desde PowerShell:

```powershell
Set-Location 'C:\Users\Windows 10\Documents\Codex\waterpulse-nl'
npm.cmd install
npm.cmd start
```

Abre **http://127.0.0.1:4173**. En este equipo las dependencias ya están instaladas. El servidor escucha sólo en el equipo local. Puedes cambiar el puerto con `$env:PORT = '4174'` antes de arrancar.

Selecciona una presa, filtra por madurez y fechas, y consulta el detalle de una escena. El filtro inicial se limita a productos validados cuya huella incluye el punto de referencia. Desactiva la restricción espacial para inspeccionar resultados que sólo intersectan la caja de búsqueda. Actualizar vuelve a consultar CMR; exportar descarga evidencia JSON. Las fechas son UTC.

La base cartográfica OpenStreetMap necesita conexión. Los controles, la tabla, las huellas y los snapshots funcionan sin ella; no se descarga ni precarga cartografía. El mapa representa disponibilidad SAR, no superficie de agua.

## Resultado principal

Sobre el punto representativo de Cerro Prieto se verificaron **2 productos validados** (27 y 30 de octubre de 2026), **20 provisionales** y **14 beta** (12 instantes únicos). La consulta amplia por caja devuelve 3, 29 y 22 respectivamente; los resultados adicionales no cubren necesariamente el punto.

Los dos validados pertenecen a tracks distintos. No constituyen todavía un par comparable para medir cambios. La existencia de metadatos no demuestra validez de píxeles ni nivel, volumen o superficie de agua.

Fuentes y evidencia exacta: [verificación NISAR](docs/nisar-verification.md). Consulta y reglas de esta entrega: [SPEC.md](SPEC.md).

## Actualizar y probar

```powershell
npm.cmd run refresh
npm.cmd run refresh -- cerro-prieto
npm.cmd test
```

La actualización guarda un JSON por presa en `data/`. Sólo reemplaza un snapshot completo cuando las tres colecciones responden completas. Ante una falla, el servidor conserva la última consulta y muestra su fecha y advertencia. Las colecciones y puntos están en `src/config.mjs`; las consultas incluyen paginación y conservan URLs, conteos y continuidad de búsqueda.

Las pruebas usan el ejecutor integrado de Node y no requieren red. Verifican conversión CMR/GeoJSON, cobertura espacial, fallas, paginación y preservación de evidencia. Para validar el catálogo actual hay que ejecutar además `npm.cmd run refresh` con conexión.

Verificación de esta entrega: 23 pruebas automatizadas aprobadas, 11 rutas HTTP respondieron 200 y las huellas normalizadas coincidieron con los snapshots de las tres presas. La sintaxis JavaScript y los espacios del diff también se revisaron. La revisión visual e interactiva en navegador quedó pendiente: Computer Use rechazó el acceso a Google Chrome por falta de autorización; no se afirma que esa revisión haya pasado.

## Alcance pendiente

No se descargaron los HDF5 científicos de varios GB ni se clasificaron píxeles. No hay indicadores hidrológicos simulados. La próxima etapa requiere un recorte georreferenciado, máscaras de validez, un polígono de embalse y clasificación evaluada con referencia independiente. [Flujo de procesamiento propuesto](docs/processing.md).

El Markdown privado enlazado en la conversación no pudo recuperarse; esta entrega se basa en el resumen compartido y fuentes primarias. No se ha validado aquí el reglamento ni una entrega final de Space Apps 2026.

## Cuentas y API keys

**No necesitas API keys para ejecutar este prototipo o actualizar CMR.** Para descargar los archivos científicos, crea o usa una cuenta gratuita en [NASA Earthdata Login](https://urs.earthdata.nasa.gov/), abre el enlace HDF5 de un producto y completa la autorización de ASF. Para un procesamiento Python posterior utiliza autenticación interactiva con `earthaccess.login()` siguiendo [la guía oficial](https://nisar-docs.asf.alaska.edu/earthaccess/). No introduzcas credenciales en el frontend ni las guardes en Git.
