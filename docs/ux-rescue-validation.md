# AQUA PULSE · Rescate de interfaz

Fecha: 15 de noviembre de 2026, **13:02:57 UTC**. **Estado: cierre aprobado, con 94/94 pruebas Node, 27/27 Python, compilación y matriz real de navegador; capturas finales actualizadas e inspeccionadas.** Este registro complementa el [cierre de datos V2](iteration2-validation.md). Describe comportamiento y evidencia de interfaz; no valida científicamente las máscaras, el volumen, los escenarios ni los productos satelitales.

## Cambios implementados

La entrada se organiza en cuatro preguntas ciudadanas: agua, ciudad, futuro y acciones. Inicia en **2022** con La Boca seleccionada y muestra el volumen oficial, su fecha y su calidad. **Ver datos recientes** cambia a 2026. El acceso **Explorar el mapa** permanece disponible en móvil y lleva al mapa.

El mapa de agua presenta geometría vectorial cian sobre contexto Sentinel-2 con fecha propia. El radar original se consulta mediante **Ver imagen radar original**, una imagen secundaria fuera del mapa con adquisición, fuente y calidad. Su interruptor inicia desactivado y no crea una capa raster de radar en el mapa. Las clasificaciones rechazadas conservan su aviso y la posibilidad de consultar el radar, sin publicar un área aceptada. NISAR permanece separado: vista previa RGB, sin área derivada.

El contexto óptico de El Cuchillo ahora cubre todos sus recortes SAR publicados, incluida la parte sur de la presa. Usa la **misma escena `S2C_T14RMP_20260920T171743_L2A`, adquirida el 20 de septiembre de 2026 a las 17:26:43.151 UTC**, y conserva el archivo y los metadatos originales. El nuevo WebP RGBA de 951 × 1200 tiene límites EPSG:4326 `[[25.47, -99.48], [25.80, -99.19]]`; la fecha no se adapta al año histórico elegido. Una prueba verifica identidad de escena, fecha, cobertura de todos los recortes SAR, transparencia, dimensiones y hashes. Los registros SAR, hidrológicos y de escenarios permanecen sin cambios. [Procedimiento y evidencia del mapa](map-rescue.md).

La vista geográfica `mapView` y el modo del calendario son estados separados. Elegir un año conserva la vista de ciudad; elegir una presa devuelve la vista de agua. Los controles básicos son contextuales: agua candidata para la presa y superficie construida para ciudad. Una fecha solicitada sin observación nueva conserva la fecha real anterior disponible y explica la diferencia.

GHSL tiene estados visibles de carga, listo, desactivado, no disponible y error. Cada carga valida URL y límites, espera a que la imagen esté disponible y oculta las imágenes fallidas. Hay hasta dos reintentos automáticos tras el intento inicial y un botón de reintento manual. Una generación identifica la selección vigente; las respuestas tardías de épocas anteriores se descartan. Esto permite cambiar de año, acercar, desactivar la capa o comparar dos épocas sin aceptar como vigente una respuesta antigua.

La prueba con Leaflet real detectó un problema de ciclo de vida: eliminar todos los listeners antes de retirar una imagen impedía que Leaflet desconectara sus eventos de zoom y cambio de vista. Ahora se ejecuta `removeLayer` antes de `off`; cambiar de época y acercar después no envía eventos a imágenes retiradas. Seis pruebas del mapa cubren aislamiento de capas, límites y foco, cargas obsoletas, reintentos, comparación y retirada de listeners.

La exploración multivariable usa **una sola gráfica dentro de ese módulo**, con almacenamiento y lluvia de 2022 como inicio. Los presets **Agua y lluvia**, **Clima y sequía** y **Urbanización y agua** proponen selecciones de hasta cuatro series. El índice 0–100 compara patrones; las unidades originales muestran un único eje físico compatible y explican qué series quedan fuera. Leyenda e inspector permiten consultar valor, unidad, fecha, calidad y fuente. No se unen huecos ni se inventan valores entre épocas GHSL. La gráfica independiente de almacenamiento oficial se conserva.

**Herramientas avanzadas** despliega controles especializados y metodología. La gráfica multivariable principal sigue visible en básico, junto con los avisos de calidad. En móvil, las tres presas forman una fila compacta: nombre, volumen y fecha abreviada de cada registro. La nota compartida explica la precisión temporal sin atribuir un día a registros mensuales. El encabezado opaco evita mezclar el texto que pasa por debajo al desplazarse.

## Evidencia real de navegador

El usuario autorizó Playwright con un Chrome aislado para esta revisión. Las capturas son del producto ejecutándose localmente; no son maquetas. La lectura anterior del árbol de accesibilidad y los errores de captura de Computer Use se conservan como antecedente en el registro V2, pero ya no describen todo el alcance disponible.

| Captura | Qué permite revisar |
| --- | --- |
| [Mapa anterior, escritorio](../artifacts/ux-rescue/before-map-desktop.png) | Referencia anterior al rescate. |
| [Mapa actual, escritorio](../artifacts/ux-rescue/after-map-desktop.png) | Geografía, agua candidata, fechas y calidad sin el radar gris sobre el mapa principal. |
| [Gráfica actual, escritorio](../artifacts/ux-rescue/after-chart-desktop.png) | Composición de la gráfica multivariable y controles. |
| [Entrada móvil](../artifacts/ux-rescue/after-mobile.png) | Jerarquía inicial, acceso al mapa y tarjetas de presas. |
| [Mapa móvil](../artifacts/ux-rescue/after-map-mobile.png) | Mapa, avisos y controles en pantalla estrecha. |

Las capturas `after-*` se regeneraron en la matriz aprobada y se inspeccionaron, incluido el mapa móvil. La captura anterior de un elemento de gráfica móvil incluyó el encabezado fijo por su posición de desplazamiento; el cierre utiliza una captura de la ventana real para evitar ese artefacto.

La primera revisión registró **cero errores de consola y cero solicitudes fallidas**, y ancho de documento de **390 px en una ventana de 390 px**, según [after-initial-network.json](../artifacts/ux-rescue/after-initial-network.json). Esta comprobación se refiere al documento: no afirma que cada tabla o elemento interno carezca de desplazamiento propio. Tampoco sustituye una auditoría completa de accesibilidad.

## Matriz final y pruebas

El ejecutor [scripts/verify-ux-rescue.mjs](../scripts/verify-ux-rescue.mjs) guarda el resultado en [browser-report.json](../artifacts/ux-rescue/browser-report.json). Tras dos ejecuciones aprobadas, **la matriz volvió a pasar después de corregir el radar secundario y ampliar el contexto óptico**. El informe final conserva `checkedAt: 2026-11-15T13:02:57.576Z` y `passed: true`. Las siguientes comprobaciones quedaron aprobadas en esa ejecución:

| Flujo | Comprobación de cierre |
| --- | --- |
| Entrada y mapa | Año inicial 2022, tres presas recientes, calendario histórico, imagen secundaria decodificada y cero imágenes de radar original en el mapa principal. |
| Ciudad | Seis épocas GHSL, fecha anterior disponible, activar/desactivar, acercar/alejar y comparación antes/después. |
| Concurrencia de carga | Cambios rápidos de época con una respuesta retrasada; solo la selección vigente quedó visible. |
| Recuperación de GHSL | Fallo HTTP 503 inyectado, intento inicial más dos reintentos, error visible y recuperación mediante reintento manual. |
| Gráfica | Una, dos y tres series, presets, unidades compatibles, inspector original y periodo sin datos sin puntos inventados. |
| Pantallas y herramientas | Ventanas de 1440, 1024, 768, 390 y 320 px sin desbordamiento horizontal del documento; básico/avanzado y vista NISAR funcionales. |
| Errores | Cero excepciones de página y cero errores de consola o HTTP en operación normal. Tres HTTP 503 y sus tres mensajes de consola corresponden exclusivamente al fallo GHSL inyectado. |

El cierre confirma **94/94 pruebas Node, 27/27 pruebas Python y `npm run build` aprobados**. Las 16 pruebas SAR están incluidas en esas 27; la prueba Python añadida verifica el contexto ampliado de El Cuchillo y preserva su procedencia. La matriz de navegador es adicional a las pruebas Node y no está incluida en ese conteo.

La revisión detectó una condición de carrera del radar secundario: una carga tardía podía reaparecer después de cambiar a 1975, periodo sin radar disponible. La regresión reprodujo el fallo antes de la corrección y pasó después. La suite completa y la matriz de navegador final se ejecutaron después de esa corrección; no queda una implementación pendiente dentro de este hito.

## Límites que se mantienen

El agua SAR sigue siendo una clasificación experimental: 30 observaciones reales, 24 áreas candidatas y seis rechazos. Los 123 registros de almacenamiento conservan 111 observados y doce estimaciones oficiales. GHSL incluye seis épocas y mantiene ausentes 2000, 2005, 2010 y 2015. Dynamic World sigue sin exportación autenticada; DENUE sigue desactivado hasta vincular edición verificada y hash. Las tres vistas NISAR RGB no producen área ni volumen.

La comprobación visual no convierte estas fuentes en validación de terreno ni valida los escenarios de persistencia/P25/P75. Los avisos de calidad, fechas y procedencia forman parte de la interfaz y del [contrato de datos](DATA_CONTRACT.md).

El [video V1](../public/media/aqua-pulse-evidence-backup.mp4) permanece intacto como respaldo de evidencia. No incluye el diseño del rescate, la ampliación completa de V2 ni imágenes NISAR. El [recorrido de demo](DEMO.md) describe cómo mostrar la interfaz actual y distingue ese respaldo.
