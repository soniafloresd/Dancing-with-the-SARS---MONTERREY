# WaterPulse NL — V1: disponibilidad SAR verificable

## Objetivo y alcance
Prototipo local para comprobar observaciones NISAR GCOV en Cerro Prieto, La Boca y El Cuchillo, Nuevo León. La primera entrega consulta NASA CMR sin claves, muestra huellas, fechas, nivel de madurez y enlaces originales; exporta evidencia JSON. El resumen recibido es la fuente de requisitos; el Markdown privado enlazado no fue accesible.

## Supuestos
- Nuevo proyecto local porque no se encontró un repositorio asociado.
- Catálogo real, sin inventar niveles, volúmenes, áreas de agua o tendencias.
- Las cajas de búsqueda son áreas aproximadas alrededor de las presas; no polígonos de inundación.
- Descubrir un producto no equivale a validar sus píxeles. La descarga autenticada y el procesamiento de ráster quedan como siguiente fase documentada.

## Arquitectura y comandos
Node.js >=22, módulos ESM, servidor HTTP local, HTML/CSS/JS y Leaflet. Sin servicios de pago.
`npm install`; `npm start`; `npm test`; `npm run refresh`.
`src/`: configuración, cliente CMR y servidor; `public/`: interfaz; `data/`: evidencia real; `tests/`: pruebas de lógica y HTTP; `docs/`: investigación y acceso.

## Contrato API
GET `/api/reservoirs` -> array de `{id,name,region,bbox:[west,south,east,north],point:[lon,lat],coordinateSource}`.
GET `/api/catalog?reservoir=cerro-prieto` -> último snapshot; `&refresh=1` vuelve a consultar CMR y guarda evidencia. Una falla nunca se convierte en cero observaciones.
Respuesta: `{schemaVersion:1,generatedAt,reservoir,source:'live'|'snapshot',warning?,collections:[{id,shortName,maturity:'validated'|'provisional'|'beta',title,queryUrl,totalHits,complete,granules:[{id,title,start,end,geometry,links:[{href,rel,title}],sizeMB}],error?}]}`.
`geometry`: GeoJSON Polygon/MultiPolygon o null. Consultas con paginación, deduplicación de IDs y límites explícitos. Las madureces se muestran separadas.

## Interfaz
Español. Estética de observatorio: fondo marfil, tinta azul oscuro, acentos verde azulado; mapa principal, selector de presa, filtros de madurez/fecha, cronología, tabla y ficha de evidencia. CTA principal actualizar catálogo; exportación JSON. Estados de carga, vacío, error y snapshot visibles. Diseño usable a 390px y escritorio; controles etiquetados y teclado. Referencias funcionales: NASA Earthdata Search y ASF Vertex, sin copiar marcas. No representar huellas SAR como superficie de agua.

## Estilo y límites
Funciones pequeñas, constantes descriptivas, `async/await`, DOM con `textContent` para texto externo. Ejemplo: `if (!reservoir) throw new Error('Presa desconocida');`.
Siempre: conservar procedencia y hora UTC, validar parámetros y separar madurez. Nunca: incluir secretos, exponer archivos fuera de public/vendor, afirmar resultados de ráster no procesados.

## Verificación y orden
1. Consultas reales y normalización: pruebas de coordenadas CMR, paginación, fallas y duplicados.
2. Servidor local y snapshots: comprobaciones HTTP y errores.
3. Visualización: mapa/tabla coherentes, filtros, exportación, navegación móvil y escritorio.
4. Informe: registros exactos, limitaciones y pasos Earthdata al final.

## Criterios de aceptación
Arranca con un comando, muestra evidencia real verificable sobre Cerro Prieto, permite cambiar las tres presas y filtrar, conserva snapshot ante caída de red, exporta resultados y no necesita API keys para el catálogo. No se promete aún monitoreo hidrológico ni una entrega completa de Space Apps.
