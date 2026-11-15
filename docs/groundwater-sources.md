# Acuíferos de Nuevo León: fuentes y transformación

El módulo utiliza los 23 acuíferos que CONAGUA clasifica en Nuevo León en su cartografía de disponibilidad de 2023. Son límites hidrogeológicos: no equivalen al municipio de Monterrey, a su zona metropolitana ni a un recorte por frontera estatal.

## Fuentes oficiales

- [Cartografía y atributos SHP de disponibilidad 2023](https://sigagis.conagua.gob.mx/gas1/sections/docs/c_acuiferos_09112023.zip): fuente de todas las geometrías y de los campos numéricos publicados.
- [Tabla de Nuevo León](https://sigagis.conagua.gob.mx/gas1/sections/Edos/nleon/nleon.html): contraste independiente de los 23 nombres y de los 92 valores R, DNC, VEAS y DMA.
- [Portal de disponibilidad](https://sigagis.conagua.gob.mx/gas1/sections/Disponibilidad_Acuiferos.html) y [acuerdo DOF del 9 de noviembre de 2023, copia CONAGUA](https://sigagis.conagua.gob.mx/gas1/sections/pdf/DMA_DOF_09112023.pdf): fecha de publicación del balance.
- [Metadato de la cartografía](https://sigagis.conagua.gob.mx/gas1/sections/docs/2023_ACUIFEROS_DMA.pdf): fecha del conjunto 9 de noviembre de 2023; elaboración del metadato 14 de julio de 2025. Su fecha posterior no convierte el balance en una observación de 2025.
- [Parámetros de cálculo de CONAGUA](https://sigagis.conagua.gob.mx/gas1/sections/parametros_calculo_dma.html): interpretación de los componentes del balance.
- [Estudio del acuífero 1906](https://sigagis.conagua.gob.mx/gas1/Edos_Acuiferos_18/nleon/DR_1906.pdf): portada 2024; corte REPDA 30 de diciembre de 2022; balance en páginas impresas 39–40. Los estudios de los demás acuíferos se enlazan individualmente; sus años y cortes no se atribuyen por analogía.

## Archivos y procedencia

`public/data/groundwater/index.json` contiene los 23 balances, unidades, fuentes, fechas, limitaciones, procedencia y hashes de los artefactos. `aquifers.geojson` contiene los límites y conserva su propia fuente y fecha aunque falle la carga de los balances. `source-snapshot.json` guarda la consulta de selección, los atributos originales, los anillos originales, los hashes de cada miembro del ZIP y la transcripción de contraste de la tabla oficial.

El ZIP se descargó desde la URL pública oficial mediante Chrome el 15 de noviembre de 2026. No se modificaron proxies ni controles de seguridad. El original de Descargas permanece intacto.

SHA-256 del ZIP de 4,111,391 bytes:

```text
033084562bf100a6392deb411b47cfd1a7f0862fd6324e5c466b4dd043128ee0
```

Transformación realizada:

1. Comprobar CRC del ZIP y correspondencia de los 653 registros SHP, SHX y DBF.
2. Seleccionar `CLV_EDO = '19'`: identificadores 1901, 1902, 1903 y 1905–1924. La tabla oficial no incluye 1904.
3. Leer los polígonos con la [especificación de shapefile de ESRI](https://www.esri.com/library/whitepapers/pdfs/shapefile.pdf). El archivo PRJ declara WGS 84 geográfico; no se reproyectó.
4. Convertir a GeoJSON orientando los anillos exteriores en sentido antihorario y conservando los interiores. No hubo simplificación, redondeo, recorte, suavizado ni reparación topológica. Se conservaron los 4,961 vértices originales de los 23 polígonos.
5. Conservar `RECARGA_TO`, `DESCARGA_N`, `VEAS` y el saldo publicado en `DMA_POSITI` o `DMA_NEGATI`. La fórmula se comprobó, pero no reemplazó ningún dato publicado.
6. Corregir únicamente nombres de presentación con la tabla oficial: el DBF contiene caracteres de sustitución en algunos acentos. Los atributos originales permanecen en el archivo de procedencia.

La extensión se calculó a partir de las coordenadas, en orden oeste, sur, este, norte: `[-100.85336535435667, 23.362271046375493, -99.07191493064094, 27.79886027844364]`. No se reutilizó la extensión incongruente impresa en el documento de metadatos.

## Significado de los valores

Todas las cifras del balance están en **hm³/año**. R es recarga media anual; DNC, descarga natural comprometida; VEAS es el volumen administrativo utilizado por CONAGUA para el componente de extracción, que puede integrar varios conceptos registrados o pendientes. VEAS no debe presentarse como bombeo medido en tiempo real.

La disponibilidad media anual publicada cumple `DMA = R − DNC − VEAS`. Para 1906: `143.7 − 45.8 − 110.285534 = −12.385534 hm³/año`. Se usa el agregado publicado de VEAS; no se reconstruye sumando componentes de documentos con diferencias de redondeo.

Hay 13 balances negativos y 10 positivos en este conjunto. Un saldo negativo identifica déficit en el balance publicado: no significa acuífero vacío, no cuantifica su almacenamiento total y no predice la fecha de agotamiento ni el servicio de agua de una vivienda. No se suman estos flujos anuales al volumen puntual de las presas. No hay una serie de nivel freático o de subsidencia medida en este conjunto.

`publicationDate`, `reportYear`, `repdaCutoffDate` y `retrievedAt` representan hechos diferentes. Solo 1906 tiene año del estudio y corte REPDA verificados en el PDF; los demás mantienen `null`. La fecha de consulta de 2026 no actualiza científicamente el balance de 2023.

## Contexto óptico y condiciones de uso

`contextLayer` es una copia exacta del registro existente `satellite-monterrey` de `public/data/urban/index.json`, incluida su fecha de adquisición del 4 de noviembre de 2026 y su `sourceId`. Su fuente se conserva en `sources`. Es una imagen óptica de superficie; no observa el agua subterránea ni demuestra hundimientos.

El apartado 8.2 del metadato oficial describe uso gubernamental y solicitud mediante oficio para interesados no gubernamentales. Los artefactos conservan esta condición en `usageNotice`: no se declara una licencia abierta ni se interpreta la descarga pública como autorización adicional de reutilización.

## Comprobaciones

- CRC del ZIP y 653 correspondencias SHP/SHX correctas.
- 23 identificadores coincidentes entre geometrías, atributos y tabla oficial.
- 92 valores numéricos de la tabla coincidentes exactamente usando aritmética decimal.
- 23 ecuaciones de balance coincidentes con el saldo publicado.
- 23 geometrías válidas con Shapely, anillos cerrados y coordenadas originales conservadas.
- Los hashes de la fuente y de los artefactos permiten verificar que no cambiaron los datos.

La revisión científica independiente está en [groundwater-scientific-qa.md](groundwater-scientific-qa.md).
