# Dynamic World: comprobación de acceso

Revisión del 15 de noviembre de 2026. El proyecto no publica una capa Dynamic World ni valores derivados de este conjunto.

## Resultado observado

La [página oficial del producto](https://dynamicworld.app/about/index.html) y el [catálogo de Earth Engine](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_DYNAMICWORLD_V1) responden sin credenciales. El acceso de lectura al recurso de la colección mediante la API oficial respondió **HTTP 401, `UNAUTHENTICATED`**. La prueba no envió autenticación, no leyó `.netrc` y no utilizó una sesión del navegador.

El detalle reproducible se encuentra en [dynamic-world-access.json](../../public/data/urban/dynamic-world-access.json). Para repetirlo:

```powershell
.venv/Scripts/python processing/urban/check_dynamic_world_access.py
```

La comprobación distingue documentación pública, visualización pública y exportación científica. No encontramos una exportación oficial de píxeles, sin credenciales y verificable sobre Monterrey, en las rutas documentadas consultadas. Esto no afirma que toda visualización pública esté bloqueada ni que no pueda existir un archivo compartido por otro equipo. Un visor público o una imagen coloreada no basta para incorporar áreas o probabilidades al proyecto.

## Producto y significado

El catálogo identifica `GOOGLE/DYNAMICWORLD/V1`, con píxeles de 10 m y datos desde el 27 de junio de 2015. Incluye nueve probabilidades de clase y una etiqueta de clase dominante por imagen Sentinel-2 L1C disponible. La disponibilidad global no garantiza una observación válida de cada lugar en cada día. Hay máscaras de nubes y sombras y se recomienda considerar la confianza de la clasificación.

Su banda `built` expresa una probabilidad de clase; no equivale a los metros cuadrados construidos por celda que contiene GHSL. Por ello no se debe concatenar una suma de probabilidades Dynamic World con la serie GHSL como si midieran lo mismo. Una futura serie deberá identificar método, periodo de composición, cobertura válida y sensibilidad al umbral, con validación separada.

La licencia es CC BY 4.0. La atribución corresponde al proyecto Dynamic World de Google, National Geographic Society y World Resources Institute, además del aviso Copernicus pertinente. La referencia científica es [Brown et al. (2022), DOI 10.1038/s41597-022-01307-4](https://doi.org/10.1038/s41597-022-01307-4).

## Acceso necesario para una futura integración

La [guía oficial de autenticación](https://developers.google.com/earth-engine/guides/auth) requiere autenticación e inicialización con un proyecto de Google Cloud autorizado. La [API oficial `getPixels`](https://developers.google.com/earth-engine/reference/rest/v1/projects.assets/getPixels) también exige autorización para recuperar píxeles. Una API key pública de mapas no sustituye este acceso.

Cuando se disponga de una cuenta y un proyecto habilitado para Earth Engine:

1. Autenticar el cliente con `ee.Authenticate()` e inicializarlo con `ee.Initialize(project='ID_DEL_PROYECTO')` siguiendo la guía oficial. Mantener las credenciales fuera del repositorio.
2. Filtrar la colección sobre el rectángulo fijo `[-100.60, 25.50, -100.00, 26.00]` y un periodo explícito; conservar IDs de imágenes, versiones del algoritmo y máscaras de validez.
3. Exportar bandas científicas reales, guardar su procedencia y definir un indicador que no confunda probabilidad, clasificación y fracción construida.
4. Revisar cobertura, calidad y geometría antes de preparar capas ligeras para el navegador. La ausencia de exportación permanece como ausencia de datos.

El desarrollo y la serie histórica GHSL continúan sin estas credenciales. DENUE sigue deshabilitado hasta verificar una edición vinculada al archivo exacto.
