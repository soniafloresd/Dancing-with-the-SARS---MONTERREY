# AQUA PULSE — Cierre de las correcciones finales

15 de noviembre de 2026. Implementación integrada en `feature/intuitive-water-experience`. Esta matriz reemplaza los criterios temporales del rediseño anterior: ahora las fechas sin observaciones se omiten del selector de cada capa.

## Cambios y evidencia

| Criterio | Implementación y comprobación |
| --- | --- |
| Fechas reales por capa | Catálogos derivados de observaciones y archivos procesados. Sentinel-1 exige radar disponible; NISAR usa sus vistas procesadas; GHSL exige área y raster; almacenamiento exige registro oficial. Pruebas DOM y catálogo aprobadas. |
| Años sin SAR | 1995 no aparece en radar. Año y fecha se reconstruyen al cambiar presa o capa. Las fechas externas no se agregan al catálogo. |
| Play sin imágenes falsas | Recorre el catálogo real y se detiene en la última fecha. Desde la última, reinicia en la primera observación real. Sin interpolación. |
| Clasificación radar rechazada | Muestra el radar original de esa adquisición y «sin medición fiable». No dibuja máscara ni área aceptada. Comparación A/B preserva cada adquisición. Prueba con Leaflet real aprobada. |
| Accesos superiores | Dos tarjetas enlazan directamente el explorador de presas o el mapa urbano. Los controles cambian al contexto elegido. Pruebas DOM y lectura de Chrome. |
| Vista sencilla de presas | Una sola experiencia radar en modo básico. El selector de otras fuentes y el conmutador adicional Agua/Ciudad quedan en herramientas avanzadas. La gráfica oficial conserva su propio período y no cambia la imagen radar al seleccionar una fecha ausente del catálogo. |
| Años de almacenamiento | Solo se ofrecen años y presets con valores oficiales válidos de las series visibles. Ocultar una serie reevalúa la disponibilidad; la ausencia no se transforma en cero. |
| Urbanización | Seis épocas GHSL, transparencia del 65%, leyenda verde y comparación de áreas. Referencia Sentinel-2 de 4 noviembre 2026 claramente fija. Ambos archivos comparten límites y proporción espacial. |
| Población y demanda | Cuatro censos INEGI, municipio 19039. El supuesto editable no se presenta como consumo medido. Gráfica con puntos sin interpolación. Nueve pruebas del módulo aprobadas. |
| Agricultura | Una acción principal y dos adicionales; fuentes y más consejos plegados. Mantenimiento, caudal y programación condicionados al sistema/cultivo. Lluvia vencida no se presenta como futura. Siete pruebas aprobadas. |
| Predictor | Predicción base numérica para las tres presas y horizontes de 30/60/90 días desde su registro oficial más reciente incluido, 3 noviembre 2026. Fuente gubernamental visible, escenarios históricos separados y recuperación a la referencia cuando faltan cambios históricos. El anuncio de trasvase se advierte sin descontarlo como ejecución. No garantiza suministro ni inventa confianza. |
| Avanzado | Cerrado inicialmente al final. Una gráfica con intervalo observado y tres presets. Datos faltantes no se convierten en ceros. |
| Móvil y capturas nuevas | CSS adaptable y matriz de navegador preparada; aceptación visual completa pendiente por bloqueo técnico. |

Se conservaron todos los archivos SAR, GHSL, hidrología, meteorología y forecast existentes. Las adiciones de datos de esta etapa son población censal, fuentes de consejos agrícolas y un archivo separado de contexto oficial del pronóstico. No se cambió el stack ni se instalaron dependencias.

## Pruebas ejecutadas

- `node --test --test-isolation=none --test-reporter=tap --test-reporter-destination=artifacts/ux-final/node-tests.tap`: **134/134**, cero fallos, cero omitidas; 230.6 segundos. Incluye los últimos cambios del predictor, catálogos, enlaces y selección de años. [Informe TAP completo](../artifacts/ux-final/node-tests.tap).
- Se corrigió una regresión detectada al ocultar todas las series: la gráfica recuerda el período cuando vuelven a activarse. Una fila sin valor conserva el hueco en la tabla y no permite seleccionar una observación inexistente. Se corrigieron dos enlaces desde ciudad hacia la gráfica de agua oculta.
- Python: `python -m unittest discover -s tests -p '*_test.py'`: **27/27**, 4.836 segundos. Incluye georreferenciación, máscaras, transparencia y procedencia de los datos conservados.
- `node scripts/build.mjs`: compilación aprobada. `git diff --check` y sintaxis de módulos/script de navegador: aprobados.
- Servidor local `http://127.0.0.1:4175/`: `/api/health` devuelve 200. La suite HTTP verifica las rutas y archivos procesados.
- QA independiente de agricultura, demanda y comparación urbana: sin bloqueadores científicos.
- Revisión independiente final de predicción y consejos: origen, unidades, horizontes y anuncio de trasvase correctos; no se presenta validación operativa.
- Pulido de diseño: nueve hojas CSS parseadas, controles principales de 44–48 px y contrastes calculados superiores a 8:1 en las combinaciones revisadas. No sustituye inspección de composición en navegador.

Se usó `--test-isolation=none` porque el ejecutor estándar intenta crear subprocesos bloqueados en este entorno. Las pruebas jsdom no sustituyen un navegador con renderizado real.

## Revisión de navegador: alcance real

Chrome abrió `http://127.0.0.1:4175/aqua.html`. La lectura nativa del árbol de accesibilidad mostró los dos accesos superiores, los controles temporales de catálogo, seis épocas urbanas, los cuatro censos, 1,142,994 habitantes en 2020, el supuesto de 100 L y el cálculo de 41.72 hm³/año. También mostró el pronóstico desde 3 noviembre 2026, las limitaciones de suficiencia, las recomendaciones y los paneles científicos cerrados. Esta lectura se realizó durante la integración; no constituye aceptación visual del estado final.

En el reintento posterior se cargó la versión final con `?revision=final-ux-2` y zoom de 100%. El árbol de accesibilidad confirmó la ausencia del selector adicional en modo básico, radar de 3 noviembre 2026, «Solo años con registros de las presas visibles», «Fecha explorada» y «Predicción base a 30 días» de La Boca: 38.7 hm³ al 3 diciembre 2026, fuente SADM. La edición nativa del supuesto doméstico a 150 L produjo 62.58 hm³/año y 171,449,100 L/día. Las capturas siguen fallando; esta comprobación de contenido e interacción no certifica la composición visual ni la matriz móvil.

La captura nativa devolvió `FrameArrived timed out`, los clics `coordinate input geometry is unavailable` y acciones posteriores agotaron el tiempo de espera. El usuario restauró la ventana y se pudo leer la página, pero persistió el fallo de captura/control. El navegador integrado indicó `The browser access host is unavailable`; Playwright no pudo lanzar Chrome (`spawn EPERM`). No se ha inspeccionado la consola final ni completado la matriz móvil. No se presentan capturas previas como evidencia de estos cambios.

`scripts/verify-ux-redesign.mjs` contiene la aceptación reproducible para escritorio, 1024/768/390/375/320 px, paisaje, movimiento reducido, fechas, capas, población/demanda, escenarios, consejos y gráficos. Guarda capturas e informe en `artifacts/ux-final`; un fallo de lanzamiento queda explícito y no se marca como prueba aprobada.

```powershell
$env:AQUA_URL = 'http://127.0.0.1:4175/'
# Playwright debe estar instalado en .cache/browser-tools o indicado por PLAYWRIGHT_MODULE.
node scripts/verify-ux-redesign.mjs
```

## Datos que siguen faltando

No hay una serie histórica compatible de consumo doméstico por persona ni de consumo industrial. Se conserva un escenario doméstico editable y un indicador económico industrial separado. La población municipal no representa la zona metropolitana ni el rectángulo GHSL; no se armonizaron cambios históricos de límites municipales.

Faltan épocas GHSL 2000/2005/2010/2015, exportación Dynamic World e inventario DENUE verificados. Para evaluar suficiencia del suministro faltan demanda total, operación, aportaciones y fuentes adicionales. No se inventan probabilidades de sequía, años censales, observaciones radar ni estimaciones industriales.

## Publicación

El remoto `spaceapps` identifica el repositorio oficial `soniafloresd/Dancing-with-the-SARS---MONTERREY`. La publicación se realiza con push normal a la rama de trabajo; no se usa force push. El resultado y SHA se comunican al cerrar la tarea. Una rama publicada no equivale a despliegue externo ni a aceptación visual.
