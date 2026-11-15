# AQUA PULSE

**The Hidden History of Monterrey's Water Crisis**

Proyecto NASA Space Apps 2026. Repositorio original: **Dancing-with-the-SARS---MONTERREY**. Esta integración conserva tanto el commit inicial del repositorio como el historial de la demo local WaterPulse NL. La evolución hacia AQUA PULSE se realiza por hitos comprobables; no se presentan funciones pendientes como terminadas.

## MVP AQUA PULSE — 15 noviembre 2026

La ruta principal sirve el nuevo observatorio; el catálogo original sigue disponible en `/index.html`, sin eliminar su código ni su historial.

- Mapa Leaflet de las tres presas con marcadores, selección, vista regional y capas independientes.
- Nueve recortes reales Sentinel-1 RTC: 9 enero, 20 julio y 17 noviembre de 2022, sobre tres presas. Radar y máscaras experimentales; los resultados que fallan el control de calidad no muestran un área ni una máscara de agua.
- Línea temporal con adquisiciones reales, reproducción, velocidad y comparador antes/después. Cada indicador conserva la fecha real de su último registro disponible; no se interpola entre imágenes.
- 87 registros oficiales de almacenamiento en hm³, 29 por presa. Fuentes CONAGUA/SMN, SADM y anexos del Gobierno de Nuevo León; estimaciones oficiales y huecos señalados. Suma de tres presas exclusivamente en periodos comunes.
- Cuatro recortes Sentinel-2 de contexto, con fecha propia, y superficie construida GHSL de 1975/2020 en un rectángulo fijo de estudio. El fondo óptico no representa la fecha histórica del radar.
- Tres vistas previas oficiales NISAR GCOV en color, descargadas de NASA GIBS: Cerro Prieto y El Cuchillo, 30 octubre 2026; La Boca, 6 noviembre 2026. La fecha efectiva se verificó contra cabeceras GIBS y metadatos CMR. Son visualizaciones de radar real, **sin área derivada**; su modo temporal está separado de Sentinel-1.
- Catálogo NISAR auténtico con madurez separada. Los productos de origen de estas tres vistas pertenecen a la colección validada; eso no valida una clasificación propia. El procesamiento numérico de HDF5 sigue pendiente de acceso Earthdata; **NISAR no observó la sequía de 2022**.

El predictor, Dynamic World, DENUE y la exploración multivariable se posponen para proteger la demo. Los 1,836 registros meteorológicos ERA5 preparados en `public/data/hydrology/weather.json` son reanálisis modelado, no mediciones de estación, y todavía no se presentan como un predictor.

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

El [respaldo de presentación](http://127.0.0.1:4173/backup.html) incluye un MP4 local de 114 segundos y ocho láminas con datos reales. Es un recorrido de evidencia, no una grabación simulada de la interfaz. Consulta [DEMO.md](docs/DEMO.md) y [PITCH.md](docs/PITCH.md) para el ensayo.

### Arquitectura y reproducción

| Componente | Implementación |
|---|---|
| Interfaz | `public/aqua.html`, `aqua.css`, módulos `aqua*.mjs`; HTML/CSS/JavaScript sin framework |
| Mapa | Leaflet 1.9.4, GeoJSON y PNG/WebP pequeños en EPSG:4326 |
| Servidor local | `src/server.mjs`, Node HTTP; escucha solo en 127.0.0.1 |
| Catálogo NISAR | NASA CMR/ASF, snapshots originales en `data/` |
| Procesamiento | Python en `processing/sar/` y `processing/urban/`; Node en `processing/hydrology/` |
| Contrato | [DATA_CONTRACT.md](docs/DATA_CONTRACT.md), índices con fuentes, fechas, unidades, calidad y URL |
| Vercel | `npm run build` → `dist/`; funciones Node en `api/`; configuración en `vercel.json` |

La aplicación consume resultados pequeños ya procesados. No descarga HDF5 NISAR completos en el navegador. Consulta los README de [SAR](processing/sar/README.md), [hidrología](processing/hydrology/README.md) y [urbanización](processing/urban/README.md) para fuentes y comandos de reproducción.

### Reglas científicas de esta entrega

**Área no es volumen.** Las máscaras SAR estiman agua candidata en km²; el almacenamiento oficial está en hm³. No calculamos porcentajes usando capacidades inconsistentes. Las máscaras no son una cartografía validada: su metodología y diagnósticos se conservan por observación. La resolución nativa Sentinel-1 (~20 × 22 m) se distingue del espaciado de su rejilla de 10 m.

La serie hidrológica es parcial. Los CSV históricos SIH quedaron bloqueados por el proveedor; se recuperaron tablas oficiales alternativas. Dos anexos se consultaron mediante texto indexado de sus documentos oficiales y se identifica esa limitación. Los cortes diarios CONAGUA/SMN de junio 2024 y CONAGUA/SADM de enero 2022/2023 se contrastaron con PDF descargado y renderizado. Los meses sin día conocido conservan formato `YYYY-MM`; no se inventa una fecha diaria.

GHSL representa superficie construida estimada en `[-100.60,25.50,-100.00,26.00]`, no el límite oficial del área metropolitana ni actividad industrial. Los años 1975/2020 son épocas nominales del modelo. Las relaciones visuales entre variables no demuestran causalidad.

### Preparación de Vercel

Importa este repositorio, selecciona Node.js 24 y deja que `vercel.json` defina instalación, compilación y salida. No se necesitan variables secretas para el MVP. Las funciones de catálogo conservan el snapshot cuando falla NASA CMR y no escriben en el sistema de archivos de producción. La configuración sigue la [documentación de Vercel](https://vercel.com/docs/project-configuration/vercel-json). No se ha realizado todavía un despliegue externo de AQUA PULSE.

### Estado de verificación

La compilación local y las pruebas de lógica, API, contratos, fechas, datos y procesamiento se ejecutan antes de cada publicación estable. Las pruebas DOM son complementarias: no sustituyen comprobar el diseño en un navegador real. La activación de la ventana de Chrome mediante Computer Use está fallando actualmente; la revisión visual de escritorio/móvil continúa pendiente, sin declararla aprobada.

Último control automatizado del MVP: **51 pruebas Node y 20 pruebas Python aprobadas**, además de `npm run build`. Se ejecuta Leaflet real sobre un DOM de prueba para verificar exclusión de máscaras rechazadas, selección temporal, separación NISAR/Sentinel-1 y reutilización de capas; esto no verifica apariencia en pantalla. El MP4 se decodificó y se comprobaron duración, dimensiones y hashes de los datos utilizados.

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
