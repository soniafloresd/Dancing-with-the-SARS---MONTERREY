# AQUA PULSE — Iteración 2

Estado: autorizado por la petición de implementación del usuario del 15 de noviembre de 2026. Esta especificación concreta sus criterios; no introduce una espera de aprobación.

## Objetivo
Explorar cualquier año 1975–hoy sin fabricar observaciones, distinguir fecha solicitada de fecha de evidencia y enlazar mapa, almacenamiento, explicación, escenarios y acciones responsables.

## Módulos y orden
| Módulo | Responsabilidad | Dependencias / propietario |
|---|---|---|
| temporal | Selección global, precisión, cobertura y antigüedad | root, public/aqua-temporal.mjs y controlador |
| satellite | Nuevas adquisiciones reales y máscaras experimentales | SAR, processing/sar y public/data/sar |
| urban | Épocas GHSL reales 1975–2020 y evaluación Dynamic World | urbano, processing/urban y public/data/urban |
| explain | Almacenamiento con huecos explícitos y comparación multivariable | root, módulos de gráficas |
| forecast | Persistencia, escenarios transparentes y evaluación temporal posible | hidrología, processing/forecast y aqua-forecast |
| advisory | Recomendaciones por perfil, evidencia y límites | segunda ola, aqua-advisory |
| assurance | QA científica, DOM, navegador y publicación segura | root + auditor en segunda ola |

Orden: temporal → mapa y gráficas → pronóstico → recomendaciones → integración y auditoría. Datos pueden ampliarse en paralelo.

## Contratos
- Se conserva DATA_CONTRACT.md: fuentes, fecha, cobertura, unidades, calidad y URL. Los nuevos datos nunca reemplazan artefactos previos sin respaldo.
- `requestedDate` conserva precisión YYYY / YYYY-MM / YYYY-MM-DD / instante. `effectiveDate` se limita al día actual. Cada capa expone `observationDate`, estado y diferencia temporal, nunca se renombra una adquisición.
- Selección anual disponible para todos los años desde 1975. Selección mensual dentro del año y días concretos de observaciones; una fecha calendario solicitada no es una nueva observación.
- Sin observación anterior: vacío explícito. Con observación anterior: mostrar fecha y aviso de retención. Clasificación rechazada no se sustituye silenciosamente por una máscara más antigua.
- Volumen no escala polígonos. Reconstrucción espacial queda no disponible mientras falte una relación elevación–área–volumen verificada.
- La gráfica de almacenamiento conserva huecos, precisión mensual y estimaciones. El inspector se actualiza o queda explícitamente vacío al cambiar la fecha global.
- Comparación multivariable: unidades compatibles separadas o índice normalizado declarado; correlaciones solo en pares temporales compatibles sin relleno. ERA5 es reanálisis, ET0 no es evaporación del embalse.
- Pronóstico: baseline persistente con fecha del último volumen; escenarios exploratorios transparentes. No probabilidad, precisión o banda validada inventada. Meteorología actual separada de fechas históricas y del modelo si no hay calibración.
- Recomendaciones: perfil ciudadano/agricultor, fundamento y fuentes oficiales. No restricciones, cortes o decisiones agronómicas críticas inferidas.

## Arquitectura, comandos y estilo
Se conserva Node24, ESM, Leaflet y SVG. `npm test`; `npm run build`; `.venv/Scripts/python.exe -m unittest discover -s tests -p '*_test.py' -v`; `npm start`.
Funciones puras para fechas y cálculos, módulos pequeños de interfaz, sin dependencias nuevas innecesarias. Ejemplo: `if (!observation) return { status: 'unavailable', date: null };`.

## Diseño y verificación
Mapa principal y navegación Explorar → Entender → Pronóstico → ¿Qué puedo hacer? Mantener tokens azul oscuro/cian/esmeralda, leyendas visibles, controles con etiquetas, teclado y móvil. Referencia: diseño existente, sin copiar marcas externas.
Pruebas: todos los años, no fecha futura, retención explícita, imágenes distintas por URL, carreras de actualización, unidades, ausencia de relleno, comparación temporal, escenarios y recomendaciones por perfil. Navegador real se intentará mediante CUA; registrar bloqueo si la sesión no permite activación/captura.

## Límites
Siempre preservar demo, historial y artefactos. Nunca secretos, force push, máscaras derivadas de RGB NISAR como medición, porcentajes con capacidades ambiguas o fechas inventadas. Publicación GitHub autorizada; despliegue Vercel no ejecutado. Datos inaccesibles se documentan y no detienen módulos independientes.
