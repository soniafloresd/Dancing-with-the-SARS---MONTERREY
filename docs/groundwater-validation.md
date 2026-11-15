# Verificación de «El agua bajo nuestros pies»

15 de noviembre de 2026. Módulo independiente en `public/aqua-groundwater.mjs`, integrado en `aqua.html` con acceso superior y sección `#subsuelo`. JavaScript y Leaflet existentes; sin dependencias nuevas.

## Función entregada

- 23 polígonos oficiales de CONAGUA y 23 balances, con 1906 seleccionado inicialmente. Selector accesible, interacción con polígonos, teclado, zoom, escala, leyenda y vista conjunta.
- Indicador de disponibilidad media anual y tres componentes, conservando valores ausentes como ausencia. No se sustituye una cifra faltante por cero ni por una resta calculada.
- Fecha y fuente propias del mapa y de cada balance. La procedencia geométrica sobrevive si falla el archivo de balances.
- Fondo continuo Esri World Imagery con nombres de localidades, sin limitarse al recorte óptico de Monterrey. Se identifica como mosaico de fechas variables y no como observación de agua subterránea. El contexto Sentinel-2 original permanece en los datos, pero ya no es el fondo predeterminado de esta vista.
- Nombres oficiales de los 23 acuíferos sobre el mapa, con filtrado de superposición y el seleccionado siempre identificado. Tanto las etiquetas como los polígonos y el selector permiten cambiar de zona.
- Si falla la capa opcional de localidades, se conserva la imagen y los nombres CONAGUA. Si falla la imagen, se usa OpenStreetMap; si también falla, continúan los límites, nombres y balances locales. El botón «Reintentar fondo» permite recuperar el proveedor original.
- Explicación principal de dos frases; metodología y alcance plegados. Botón de radar con explicación InSAR, fechas de un producto catalogado y límites de interpretación.
- Potencial de recarga deshabilitado hasta contar con geología, relieve, precipitación, cobertura, piezometría y una metodología local evaluada.

## Datos y rigor

Se descargó el ZIP público oficial mediante Chrome. No se modificaron proxies ni controles de seguridad. Los 4,961 vértices del subconjunto conservan sus coordenadas originales; solo se normalizó la orientación de anillos. Los 92 valores R/DNC/VEAS/DMA se contrastaron con la tabla estatal y los atributos del archivo oficial. Las unidades, fechas y hashes están en el manifiesto. No se usa la fecha de consulta de 2026 como actualización del balance de 2023.

La investigación sí localizó productos InSAR OPERA sobre Monterrey. La vista previa es regional y no permite validar desplazamientos locales; la descarga numérica respondió 401 sin autenticación. La interfaz no afirma que estos productos no existan: indica que la capa local aún no está integrada. No se han creado mapas simulados de deformación, pozos o probabilidad de recarga.

## Evidencia de pruebas

Las pruebas de `tests/groundwater.test.mjs` usan Leaflet real en jsdom: selección inicial, 23 polígonos reales, teclado, balances ausentes, geometrías ausentes, reintento y fallo independiente de archivos. Para el nuevo fondo se sustituyó el caso del recorte óptico por la cadena de recuperación del fondo continuo y se añadió la degradación independiente de la capa de localidades. Las seis pruebas de `tests/groundwater-data.test.mjs` contrastan identificadores, atributos, balances, fechas, unidades, anillos, posición de Monterrey, aristas originales y hashes.

Con la versión final del fondo y las etiquetas pasaron **9/9 pruebas UI**, sin fallos ni omitidas, en 25.95 segundos (`node --test --test-isolation=none tests/groundwater.test.mjs`). En la revisión de esta actualización también pasaron las **6/6 pruebas de datos**, sin cambios posteriores en los archivos científicos. Los casos de proveedores disparan eventos de Leaflet de forma controlada: verifican la recuperación, los eventos tardíos y la preservación de datos; no dependen de servicios remotos ni demuestran su disponibilidad futura. El caso con los archivos publicados confirma 23 nombres únicos, la extensión completa del mapa, selección de un acuífero fuera del antiguo recorte, etiquetas sin duplicados al cambiar zoom y fechas oficiales conservadas.

En la integración inicial, antes del cambio de fondo y etiquetas, la suite completa pasó **148/148 pruebas Node**, sin fallos ni omitidas, en 190.4 segundos (`node --test --test-isolation=none`). También pasaron **27/27 pruebas Python**, en 1.511 segundos, la compilación y `git diff --check`. Ese informe histórico se conserva en `artifacts/groundwater/node-tests.tap`; no se presenta como una nueva ejecución posterior al cambio de fondo.

## Navegador: alcance comprobado

Chrome abrió la aplicación en `http://127.0.0.1:4175/aqua.html#subsuelo`. La nueva lectura del árbol de accesibilidad mostró los botones de zonas Área Metropolitana de Monterrey (1906), Campo Buenos Aires (1907), Campo Durazno (1909) y Campo Topo Chico (1910), además del indicador «Zona seleccionada» para 1906. Se confirmó la corrección de «Extracción considerada» y el estado «Fondo satelital y nombres de localidades activos.». Este estado se establece tras recibir eventos de carga de mosaicos de ambas capas, por lo que la comprobación acredita contenido y carga real de los proveedores en Chrome; no acredita la composición visual completa.

La nueva captura nativa volvió a devolver `FrameArrived timed out`. El control automatizado no obtuvo la geometría necesaria del botón «Ver todos» para ejecutar el clic; esto no se presenta como una interacción visual aprobada ni como un fallo comprobado de los límites del mapa. La ejecución previa del script `scripts/verify-groundwater.mjs`, preparado para escritorio, 390 y 320 px, no pudo iniciar Chrome (`spawn EPERM`). El informe `artifacts/groundwater/browser-report.json` mantiene `passed: false`, sin capturas ni pruebas visuales aprobadas.

La revisión visual móvil, las capturas y la consola real quedan pendientes. No se presentan capturas anteriores de AQUA PULSE como evidencia de esta función.
