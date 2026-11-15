# Población y escenario doméstico

El módulo `public/aqua-demand.mjs` usa `public/data/demand/population.json`. Su contenedor es `#demand-module`; carga sus datos locales y presenta un estado recuperable si fallan. No requiere un servicio remoto para funcionar.

## Serie y territorio

Son cuatro totales censales del **municipio de Monterrey, clave INEGI 19039**. No son la localidad, la zona metropolitana, todo Nuevo León ni el rectángulo usado por las capas GHSL. Se conserva la delimitación y el tratamiento publicado en cada censo; no se ha hecho una armonización histórica de límites. No se generan datos entre los cuatro puntos ni se extrapola población actual.

| Censo | Habitantes | Fuente primaria y localizador |
| --- | ---: | --- |
| 1990 | 1,069,238 | [INEGI, Perfil sociodemográfico de Nuevo León, Censo 1990](https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/productos/historicos/1290/702825416706/702825416706_1.pdf#page=18), cuadro 1.2, fila 039 Monterrey, columna 1990. |
| 2000 | 1,110,997 | [INEGI, tabulados básicos de Nuevo León, Censo 2000](https://www.inegi.org.mx/contenidos/programas/ccpv/2000/tabulados/CPyV2000_NL_Poblacion.pdf#page=78), página 78 del PDF, Población 3, Parte 1, total municipal. |
| 2010 | 1,135,550 | [INEGI, Principales resultados del Censo 2010, Nuevo León](https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/productos/censos/poblacion/2010/princi_result/nl/19_principales_resultados_cpv2010.pdf#page=11), página 11 del PDF / impresa 3, municipios con mayor y menor población. |
| 2020 | 1,142,994 | [INEGI, comunicado 40/21, resultados del Censo 2020, Nuevo León](https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2021/EstSociodemo/ResultCenso2020_NL.pdf#page=2), página 2, publicado el 26 de enero de 2021. |

Verificación realizada el 15 de noviembre de 2026 con texto oficial y contraste en [DATA Nuevo León: población total y por municipio](https://datos.nl.gob.mx/n-l-poblacion-total-y-por-municipio/), portal estatal que identifica a INEGI como fuente. Para 1990 se utilizó la tabla indexada del PDF oficial y el contraste estatal; no se atribuye una inspección visual del PDF. Las URLs y los localizadores se conservan por observación en los metadatos.

El valor de 2000 **1,110,909** corresponde a la localidad de un millón o más del tabulado, no al total municipal **1,110,997** utilizado. La distinción impide mezclar territorios en la serie.

## Escenario, unidades y supuestos

El valor inicial de **100 litros por persona al día** es un supuesto ilustrativo elegido por el proyecto y editable. No se presenta como consumo oficial, consumo histórico observado, dotación universal ni recomendación de salud. No se dispone de una serie histórica de consumo doméstico por persona en este conjunto. Cambiar el supuesto aplica el mismo valor a los cuatro censos, permitiendo comparar el efecto aritmético de la población; no reconstruye el consumo pasado.

```text
litros diarios = población × litros/persona/día
hm³/año = población × litros/persona/día × 365 / 1,000,000,000
```

Un hm³ equivale a mil millones de litros. La anualización utiliza 365 días para todos los escenarios, incluso si el año censal fue bisiesto. Por ejemplo, 1,142,994 habitantes a 100 L/persona/día producen **114,299,400 L/día** y **41.719281 hm³/año** antes del redondeo de presentación. La función conserva las unidades y la precisión del cálculo; la interfaz muestra hasta dos decimales.

La estimación es doméstica e hipotética. No incluye industria, comercio, agricultura, pérdidas de distribución, población flotante, estacionalidad ni cambios de eficiencia. No equivale a extracciones totales de la red ni a la demanda hídrica total de Monterrey. No se divide el volumen puntual de presas por este flujo para afirmar suficiencia: faltan aportaciones, operación, otras fuentes y demanda total.

## Comportamiento y pruebas

El menú contiene únicamente los cuatro años censales; inicia en 2020, el último censo incluido, sin llamarlo población actual. Hay una gráfica a la vez: población censal o escenario doméstico. Ambos modos presentan puntos sin líneas de interpolación y eje vertical desde cero. Los puntos se pueden seleccionar con clic, Enter o espacio; existe una tabla con fuentes dentro del desplegable.

Una cantidad vacía, no numérica, no positiva o que desborde el cálculo no genera ceros. La demanda muestra “Sin cálculo” y la gráfica de población permanece disponible. Un dato sin fuente válida, de otro territorio o con un año duplicado ambiguo se excluye.

`tests/demand.test.mjs` cubre conversiones, rechazos de valores ausentes, procedencia y escala geográfica, selección temporal, edición del supuesto, accesibilidad de teclado, ausencia de interpolación y recuperación de errores de carga.
