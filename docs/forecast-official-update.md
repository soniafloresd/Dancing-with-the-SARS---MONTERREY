# Verificación oficial y predicción de referencia

Consulta realizada el 15 de noviembre de 2026, a las 15:52:17 UTC (09:52:17 de Ciudad de México). El resultado estructurado está en `public/data/forecast/official-context.json`. Esta verificación no cambia `storage.json`, `forecast/index.json` ni las observaciones originales.

## Último corte verificable

La página oficial [Niveles de presas de SADM](https://ayd.sadm.gob.mx/SADM/index.jsp?id_html=niveles) mantiene el corte de la Dirección de Operaciones del **3 de noviembre de 2026**, que ya está incluido en el proyecto:

| Presa | Volumen publicado, millones de m³ | Volumen normalizado, hm³ |
| --- | ---: | ---: |
| La Boca | 38.701 | 38.701 |
| Cerro Prieto | 248.947 | 248.947 |
| El Cuchillo | 714.228 | 714.228 |

Un millón de metros cúbicos equivale a un hectómetro cúbico. La suma calculada de los tres registros es **1001.876 hm³**. No se copia el total publicado de 1001.8 Mm³ ni se infieren capacidades: la página de niveles y la de operaciones presentan diferencias en las capacidades.

El contenido se pudo leer mediante el lector web de la página oficial. La URL es mutable; la fecha de consulta no sustituye a la fecha del registro. La evidencia guardada durante la incorporación de esos datos permanece en `public/data/hydrology/evidence/sadm-levels-2026-11-03.json` y su archivo `.extracted.json`.

No se afirma que el 3 de noviembre sea el último reporte existente en cualquier canal. Es el último corte oficial de almacenamiento que se pudo verificar en esta consulta. El [monitor SINA/CONAGUA](https://sinav30.conagua.gob.mx:8080/Presas/) no fue accesible con la herramienta; la [ruta del SINA](https://sina.conagua.gob.mx/sina/almacenamientoPresas.php) agotó el tiempo de respuesta. Noticias posteriores atribuyen otros valores a CONAGUA, pero faltó verificar el reporte original: no se usaron como observaciones oficiales.

## Operación anunciada después del registro

El [comunicado 155-26 de CONAGUA, publicado el 10 de noviembre de 2026](https://www.gob.mx/conagua/prensa/la-comision-nacional-del-agua-informa-sobre-el-trasvase-de-la-presa-el-cuchillo-a-la-presa-marte-r-gomez), anuncia un trasvase autorizado de **160 millones de m³** desde El Cuchillo hacia Marte R. Gómez, previsto a partir de ese día. La existencia y fecha del comunicado también aparecen en el [archivo oficial de prensa](https://www.gob.mx/conagua/es/archivo/prensa).

Se verificó el contenido indexado de la URL oficial; su apertura directa devolvió HTTP 403. No se presenta como descarga o inspección visual de un PDF. Este anuncio no indica cuánto se ha ejecutado ni ofrece un nuevo corte completo de almacenamiento. Se guarda como `announced_transfer`, con `executedVolumeHm3: null` e `incorporatedInForecast: false`. **No se resta 160 hm³ de la base ni se convierte el anuncio en una medición.**

El resultado de El Cuchillo debe indicar que la predicción no incorpora este trasvase anunciado. No se deduce de las reservas superficiales que el suministro de toda Monterrey esté garantizado.

## Qué predicción permiten los datos incluidos

La persistencia es una predicción numérica de referencia: `V(fecha objetivo) = último volumen observado`. El método ingenuo está descrito en [Forecasting: Principles and Practice, sección 5.2](https://otexts.com/fpp3/toolbox.html#some-simple-forecasting-methods). Esa referencia respalda la definición del método, no su precisión hidrológica en Monterrey.

Con origen en el registro real del 3 de noviembre, los horizontes de 30, 60 y 90 días corresponden al 3 de diciembre de 2026, 2 de enero y 1 de febrero de 2027. La persistencia arroja respectivamente el mismo valor de base en cada horizonte: 38.701 hm³ para La Boca, 248.947 para Cerro Prieto y 714.228 para El Cuchillo. La fecha del registro y la fecha objetivo deben permanecer visibles. No se supone que se midieron esos volúmenes el día de consulta.

Los escenarios históricos existentes son ensayos separados con percentiles de cambios mensuales observados; no representan probabilidades futuras. El modelo no convierte automáticamente la lluvia prevista en volumen y no modela demanda, extracciones, aportaciones, evaporación o trasvases.

El archivo existente contiene 126 registros: 114 observados y 12 estimados. Por presa hay 32 observaciones mensuales y 6 diarias observadas. La evaluación retrospectiva de persistencia utiliza 29, 26 y 23 pares para uno, dos y tres meses nominales. Para un mes nominal, el MAE es 2.275862 hm³ en La Boca, 12.534483 hm³ en Cerro Prieto y 49.672414 hm³ en El Cuchillo. Los pares se solapan; el día de medición mensual y la fecha original de publicación son desconocidos. Hay **cero pares diarios exactos a 30, 60 y 90 días** por presa. Estos diagnósticos no son precisión validada para los horizontes diarios de la interfaz y no justifican intervalos de confianza ni probabilidades de sequía.

Una etiqueta apropiada es “Predicción de referencia · persistencia”, acompañada por “Mantiene el último volumen registrado; no incorpora cambios de operación”. Los métodos y la evaluación permanecen disponibles para consulta, sin ocultar la antigüedad del dato ni el evento operativo conocido.
