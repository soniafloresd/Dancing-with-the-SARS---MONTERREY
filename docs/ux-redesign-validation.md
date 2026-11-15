# AQUA PULSE — Rediseño de experiencia

Fecha de trabajo: 15 noviembre 2026. Estado: implementación y comprobaciones automatizadas completadas; aceptación visual pendiente.

## Implementación

- Navegación Explorar, Entender, Predecir y Actuar con destinos reales y controles accesibles.
- Panel de mapa compacto, ausencia SAR explícita y botón para elegir fechas existentes. Las adquisiciones no se arrastran a otro año; GHSL y el fondo óptico mantienen sus fechas independientes. El radar rechazado no produce una medición aceptada.
- Sección «Una ciudad que crece necesita más agua»: dos mapas GHSL con la misma extensión, seis épocas disponibles y superficie estimada. Manufacturas: 47.2% del valor agregado censal bruto de **Nuevo León, 2023**, fuente INEGI CE2024, página 3. El indicador económico no representa agua consumida ni exclusivamente Monterrey.
- Comparación avanzada al final, cerrada inicialmente. Una gráfica, tres presets, dominio de observaciones válidas con 3% de margen, cobertura insuficiente explícita y fechas manuales. Ausencia y cero conservan significados distintos.
- Predictor actual independiente del año del mapa, con última observación oficial por presa, fecha, escenario y horizonte desde esa observación. Exploración histórica explícita y métodos cerrados. No publica probabilidades ni garantiza suministro.
- En casa / En el campo: recomendación principal y dos frases accionables; consejos extensos y fundamento en desplegable.
- Colores oscuros, cian/esmeralda, tipografía de sistema, foco visible, controles táctiles y estilos adaptables sin dependencias nuevas.

## Evidencia científica añadida

Fuente primaria SADM: https://ayd.sadm.gob.mx/SADM/index.jsp?id_html=niveles

El 15 noviembre 2026 se verificó por lector web el corte publicado del **3 noviembre 2026**: La Boca 38.701, Cerro Prieto 248.947 y El Cuchillo 714.228 Mm³. Mm³ equivale a hm³. Se añaden tres observaciones; las 123 anteriores y las seis fuentes previas se conservaron íntegramente.

La suma calculada de valores individuales es 1001.876 hm³; no se utiliza el total de 1001.8 de la página ni se calculan porcentajes con sus capacidades. La página es mutable: se conserva una extracción factual JSON y su alcance, sin afirmar descarga del HTML completo o inspección visual. El audit, hash y backtest del almacenamiento se regeneraron; meteorología y clima permanecen íntegros.

Fuente INEGI: https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2025/ce/CE_2024_Def_NL.pdf (página 3, sección IV).

## Comprobaciones ejecutadas

| Comprobación | Resultado |
|---|---|
| Suite completa Node, `node --test --test-isolation=none` | 112/112 aprobadas |
| Python, `python -m unittest discover -s tests -p '*_test.py'` | 27/27 aprobadas |
| `node scripts/build.mjs` | Aprobada |
| Sintaxis del nuevo script de navegador | Aprobada |
| HTTP del servidor integrado, puerto 4175 | `/api/health` responde 200 |
| Comparación profunda de observaciones/fuentes previas | Íntegras |
| Revisión independiente de corrección, legibilidad, arquitectura, seguridad y rendimiento | Sin hallazgos bloqueantes |
| Mutación de filtro de calidad en copia aislada | La prueba falla; SHA-256 restaurado |

Node se ejecutó sin aislamiento entre archivos porque el lanzamiento de subprocesos por el ejecutor estándar devuelve `spawn EPERM` en este entorno. Se ejecutaron todas las aserciones; no se omitieron pruebas. Las pruebas Leaflet reales en jsdom verifican capas/eventos, pero no renderizado ni diseño de navegador.

## Matriz de aceptación

| Criterio | Evidencia y estado |
|---|---|
| Navegación de cuatro destinos | DOM aprobado; revisión visual pendiente |
| Mapa sin fondos blancos/imágenes rotas | Gestión de capas/carga/error probada; renderizado pendiente |
| Años con y sin SAR (1995, 2016, 2019, 2023) | Pruebas DOM + Leaflet aprobadas |
| GHSL independiente y alternancia Agua/Ciudad | Pruebas aprobadas |
| Expansión urbana comprensible | Mapas reales y controles probados en DOM; legibilidad visual pendiente |
| Gráficas con rango observado y cobertura incompleta | Pruebas aprobadas |
| Avanzado cerrado al final y una gráfica | DOM aprobado |
| Predictor desde último registro oficial | SADM 3 noviembre; pruebas aprobadas |
| Escenarios distinguidos de pronóstico validado | Etiquetas/limitaciones y pruebas aprobadas |
| Comprensión en 10 segundos | Vista resumida implementada; no se ha hecho estudio con usuarios |
| Perfiles y escenarios cambian consejos | Pruebas aprobadas |
| Móvil completamente funcional | Estilos preparados; aceptación visual pendiente |
| Consola sin errores graves | Sin errores en DOM; consola de navegador pendiente |
| Capturas antes/después nuevas | Bloqueadas por entorno; no se presentan capturas antiguas como actuales |
| Publicación GitHub | Consultar el commit y resultado de push en el cierre de la tarea |

## Bloqueo visual observado

Playwright no pudo lanzar Chrome (`browserType.launch: spawn EPERM`). El navegador integrado informó `The browser access host is unavailable`. Tras la autorización explícita del usuario, Computer Use logró leer el árbol de accesibilidad de la versión anterior; las acciones visuales devolvieron `coordinate input geometry is unavailable`, `FrameArrived timed out`, timeout de `perform_secondary_action` y finalmente `Accessibility state unavailable`.

No hay evidencia visual nueva suficiente para afirmar que el rediseño aprobó escritorio/móvil o consola. La evidencia anterior en `artifacts/ux-rescue` se conserva con su alcance original. El script `scripts/verify-ux-redesign.mjs` prepara la matriz completa y las capturas; **no se ha podido ejecutar hasta completarla**.

Para ejecutarlo en un entorno con navegador habilitado, iniciar la aplicación, disponer de Playwright en `.cache/browser-tools` y ejecutar:

```powershell
$env:AQUA_URL = 'http://127.0.0.1:4175/'
# Opcional: servidor intacto de la versión anterior para capturas previas.
$env:AQUA_BEFORE_URL = 'http://127.0.0.1:4173/'
node scripts/verify-ux-redesign.mjs
```

No hay despliegue externo solicitado ni comprobado. Una publicación en una rama GitHub no equivale a aceptación visual ni a despliegue de la aplicación.

## Datos pendientes

Faltan cuatro épocas GHSL (2000/2005/2010/2015), exportación Dynamic World verificada, inventario DENUE con edición comprobada y series de consumo industrial. No hay suficiente información de demanda, operación y otras fuentes para evaluar el abastecimiento total. Las capas SAR y los escenarios siguen siendo exploratorios. Se mantienen estados funcionales de ausencia; no se rellenan huecos.
