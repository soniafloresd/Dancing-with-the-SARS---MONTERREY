# Verificación de «El agua bajo nuestros pies»

15 de noviembre de 2026. Módulo independiente en `public/aqua-groundwater.mjs`, integrado en `aqua.html` con acceso superior y sección `#subsuelo`. JavaScript y Leaflet existentes; sin dependencias nuevas.

## Función entregada

- 23 polígonos oficiales de CONAGUA y 23 balances, con 1906 seleccionado inicialmente. Selector accesible, interacción con polígonos, teclado, zoom, escala, leyenda y vista conjunta.
- Indicador de disponibilidad media anual y tres componentes, conservando valores ausentes como ausencia. No se sustituye una cifra faltante por cero ni por una resta calculada.
- Fecha y fuente propias del mapa y de cada balance. La procedencia geométrica sobrevive si falla el archivo de balances.
- Contexto Sentinel-2 local de 4 noviembre 2026, claramente óptico y de superficie. La imagen permanece oculta hasta cargar; un error la retira sin romper los polígonos.
- Explicación principal de dos frases; metodología y alcance plegados. Botón de radar con explicación InSAR, fechas de un producto catalogado y límites de interpretación.
- Potencial de recarga deshabilitado hasta contar con geología, relieve, precipitación, cobertura, piezometría y una metodología local evaluada.

## Datos y rigor

Se descargó el ZIP público oficial mediante Chrome. No se modificaron proxies ni controles de seguridad. Los 4,961 vértices del subconjunto conservan sus coordenadas originales; solo se normalizó la orientación de anillos. Los 92 valores R/DNC/VEAS/DMA se contrastaron con la tabla estatal y los atributos del archivo oficial. Las unidades, fechas y hashes están en el manifiesto. No se usa la fecha de consulta de 2026 como actualización del balance de 2023.

La investigación sí localizó productos InSAR OPERA sobre Monterrey. La vista previa es regional y no permite validar desplazamientos locales; la descarga numérica respondió 401 sin autenticación. La interfaz no afirma que estos productos no existan: indica que la capa local aún no está integrada. No se han creado mapas simulados de deformación, pozos o probabilidad de recarga.

## Evidencia de pruebas

Las ocho pruebas de `tests/groundwater.test.mjs` usan Leaflet real en jsdom: selección inicial, 23 polígonos reales, teclado, balances ausentes, geometrías ausentes, reintento, fallo independiente de archivos e imagen óptica. Las seis pruebas de `tests/groundwater-data.test.mjs` contrastan identificadores, atributos, balances, fechas, unidades, anillos, posición de Monterrey, aristas originales y hashes.

Tras integrar la función, la suite completa pasó **148/148 pruebas Node**, sin fallos ni omitidas, en 190.4 segundos (`node --test --test-isolation=none`). También pasaron **27/27 pruebas Python**, en 1.511 segundos, la compilación y `git diff --check`. El informe de la ejecución completa se conserva en `artifacts/groundwater/node-tests.tap`.

## Navegador: alcance comprobado

Chrome abrió `http://127.0.0.1:4175/aqua.html?revision=groundwater#subsuelo`. Su árbol de accesibilidad mostró el nuevo acceso, los 23 polígonos seleccionables, 1906 por defecto, −12.386 hm³/año en pantalla, la publicación de 9 noviembre 2023, el enlace al estudio oficial, los componentes y la referencia óptica fechada. Esta comprobación confirma contenido cargado, no composición visual.

La captura nativa volvió a devolver `FrameArrived timed out`. Un cambio del selector mediante control nativo agotó el tiempo de espera. El script `scripts/verify-groundwater.mjs` prepara la aceptación en escritorio, 390 y 320 px, capturas y fallo deliberado de datos con recuperación; su ejecución no pudo iniciar Chrome (`spawn EPERM`). El informe `artifacts/groundwater/browser-report.json` mantiene `passed: false`, sin capturas ni pruebas visuales aprobadas.

La revisión visual móvil, las capturas y la consola real quedan pendientes. No se presentan capturas anteriores de AQUA PULSE como evidencia de esta función.
