# AQUA PULSE · Guion de presentación

Estos guiones describen la versión 2 y sus datos incluidos. Ajustar los tiempos con un ensayo; no presentar las máscaras experimentales como mediciones validadas ni los escenarios como pronósticos operativos. El video conservado es un respaldo V1 y no contiene la ampliación V2 ni una grabación de la aplicación.

## Versión de tres minutos

**0:00–0:25 · El problema**

En Monterrey, la crisis del agua se recuerda en cortes de servicio, filas y presas que cambiaron de aspecto. Pero reconstruir lo que ocurrió exige reunir información que está separada: imágenes satelitales, reportes de almacenamiento y cambios en el territorio.

AQUA PULSE conecta esas fuentes para explorar la historia del agua en Cerro Prieto, La Boca y El Cuchillo.

**0:25–1:10 · La demostración**

En el mapa podemos elegir una presa y recorrer fechas reales seleccionadas entre 2015 y noviembre de 2026, con especial atención a la crisis de 2022. El radar aporta información incluso con nubes y permite buscar superficies compatibles con agua.

En cian mostramos el cuerpo principal conectado de agua candidata. Hay 30 observaciones Sentinel-1: 24 áreas experimentales y seis rechazos de calidad. En los rechazos conservamos la evidencia, pero no mostramos una máscara aceptada ni una cifra de área. Un rechazo no significa que la presa estuviera vacía.

La fecha solicitada y la fecha de la imagen permanecen separadas. Los fondos ópticos pertenecen a 2026; no aparentan ser fotografías de los años anteriores. NISAR aporta tres vistas oficiales recientes en falso color, sin áreas derivadas.

**1:10–1:50 · Qué aporta cada fuente**

La superficie por radar no equivale al volumen almacenado. Mostramos 123 registros oficiales en hectómetros cúbicos, con doce estimaciones identificadas y los huecos del archivo visibles. Los cortes CONAGUA de junio de 2024 permiten explorar el cambio después de Alberto sin inventar los días intermedios.

GHSL añade seis épocas de superficie construida: aproximadamente 96 kilómetros cuadrados en 1975 y 264 en 2020, dentro del mismo rectángulo. Faltan cuatro épocas. La comparación multivariable conserva unidades y fechas; no convierte una correlación en causa de la crisis.

**1:50–2:30 · Explorar escenarios con límites visibles**

El módulo Pronóstico permite comparar persistencia y cambios históricos P25/P75 a 30, 60 y 90 días. Son supuestos transparentes, no una regresión ni una predicción hidrológica validada. Se muestra la fecha del volumen que sirve de base y el error retrospectivo mensual, que no valida esos horizontes diarios exactos.

La meteorología se presenta por separado, con su ventana y fecha de consulta. No transformamos lluvia en volumen sin una relación calibrada, ni presentamos los percentiles como probabilidades de sequía.

**2:30–3:00 · Pasar de la evidencia a una revisión útil**

En Actuar, Ciudadanía y Agricultura reciben consejos con fuentes de CONAGUA, SADM y FAO: qué revisar en casa o qué información reunir sobre suelo y cultivo. Son orientaciones educativas; no anuncian cortes ni prescriben cantidades de riego.

Cada dato conserva fuente, fecha, unidad y calidad. El trabajo pendiente es explícito: validar las mediciones, mejorar el modelo y resolver los accesos faltantes. AQUA PULSE permite explorar una historia del agua que se puede comprobar.

## Versión de noventa segundos

La crisis del agua de Monterrey dejó huellas en sus presas y en la vida de sus habitantes. AQUA PULSE reúne radar satelital, almacenamiento oficial y contexto urbano para explorar esa historia.

En Cerro Prieto, La Boca y El Cuchillo hay 30 observaciones Sentinel-1 en fechas seleccionadas de 2015 a 2026: 24 áreas experimentales y seis rechazos. El cian representa el cuerpo principal conectado de agua candidata. Los rechazos no significan agua cero y consultar otro año no crea una nueva imagen.

Los 123 registros oficiales de volumen se consultan por separado. GHSL aporta seis épocas de superficie construida en un rectángulo fijo, con cuatro pendientes. NISAR muestra tres vistas oficiales recientes, sin áreas derivadas.

Podemos explorar persistencia y cambios históricos P25/P75 a 30, 60 y 90 días. No son predicciones operativas: la lluvia no alimenta el cálculo y los percentiles no son probabilidades. Los consejos de Ciudadanía y Agricultura enlazan fuentes públicas y conservan las fechas de la evidencia.

Nuestra aportación es unir evidencia, escenarios comprensibles y acciones que cada persona puede evaluar, mostrando los límites de lo que sabemos.

## Frases útiles durante preguntas

- **¿Ya predice sequías?** No. Funciona un módulo de escenarios de almacenamiento: persistencia y percentiles de cambios históricos. No produce probabilidades de sequía ni un pronóstico operativo validado.
- **¿Es regresión o usa lluvia para calcular el volumen?** No. Persistencia repite la última base observada; P25/P75 aplican cambios mensuales históricos. La meteorología tiene su propia ventana y se muestra como contexto independiente.
- **¿Los percentiles son una banda de confianza?** No. Describen la muestra histórica y pueden quedar del mismo lado de la persistencia. Hay diagnósticos mensuales retrospectivos, pero cero pares de validación a 30/60/90 días exactos.
- **¿El área es el agua disponible para consumo?** No. El radar produce una superficie candidata en km²; los volúmenes en hm³ proceden de reportes oficiales.
- **¿Los seis rechazos significan presas vacías?** No. Indican que esas clasificaciones no superaron el control de calidad.
- **¿Usaron NISAR para 2022?** No. El archivo histórico de esta demo utiliza Sentinel-1. NISAR aparece en el catálogo y en vistas previas oficiales de 2026, con sus propias fechas.
- **¿El azul de NISAR es agua detectada?** No necesariamente. Es una visualización oficial en falso color, sin máscara ni área de agua derivada por el proyecto. La madurez validada de la colección de origen no valida una medición de agua.
- **¿El crecimiento urbano explica la crisis?** Esta comparación no demuestra causalidad. GHSL muestra una estimación de superficie construida en una zona fija, sin atribuir consumos industriales ni domésticos.
- **¿Por qué faltan capas?** Dynamic World respondió 401 sin autenticación; DENUE requiere verificar la edición y el hash antes de habilitarse; cuatro épocas GHSL fallaron en el servidor JRC. No se rellenaron esos huecos con datos sintéticos.
- **¿Los consejos indican cuánto regar o cuándo habrá cortes?** No. Son reglas educativas con fuentes para revisar pérdidas domésticas, lluvia efectiva y necesidades de información del suelo/cultivo. No sustituyen decisiones locales ni instrucciones de una autoridad.
- **¿Es una grabación del sitio?** El MP4 es un recorrido de evidencia generado con los archivos reales del proyecto. Está rotulado como respaldo sin conexión; no simula una sesión de la aplicación.

Las cifras de este guion corresponden a los índices V2, no al manifiesto del video V1. El respaldo conserva nueve observaciones SAR de 2022, GHSL 1975/2020 y seis cortes de volumen de junio de 2024. No contiene la ampliación V2, escenarios, consejos ni imágenes NISAR. Su recorrido original está descrito en [DEMO.md](DEMO.md). La revisión visual de la aplicación V2 continúa pendiente; el guion no constituye evidencia de que haya pasado.
