# AQUA PULSE

**The Hidden History of Monterrey's Water Crisis**

Proyecto NASA Space Apps 2026. Repositorio original: **Dancing-with-the-SARS---MONTERREY**. Esta integración conserva tanto el commit inicial del repositorio como el historial de la demo local WaterPulse NL. La evolución hacia AQUA PULSE se realiza por hitos comprobables; no se presentan funciones pendientes como terminadas.

## Demo existente: WaterPulse NL

Explorador local de observaciones NISAR GCOV para Cerro Prieto, La Boca y El Cuchillo. Incluye datos reales consultados en NASA CMR/ASF el 14 de noviembre de 2026, hora de México (15 de noviembre UTC). Esta versión verifica disponibilidad, madurez y huellas; el procesamiento de píxeles de agua sigue pendiente.

## Abrir

Necesitas Node.js 22 o superior. Desde PowerShell:

```powershell
Set-Location 'C:\Users\Windows 10\Documents\Codex\waterpulse-nl'
npm.cmd install
npm.cmd start
```

Abre **http://127.0.0.1:4173**. En este equipo las dependencias ya están instaladas. El servidor escucha sólo en el equipo local. Puedes cambiar el puerto con `$env:PORT = '4174'` antes de arrancar.

Selecciona una presa, filtra por madurez y fechas, y consulta el detalle de una escena. El filtro inicial se limita a productos validados cuya huella incluye el punto de referencia. Desactiva la restricción espacial para inspeccionar resultados que sólo intersectan la caja de búsqueda. Actualizar vuelve a consultar CMR; exportar descarga evidencia JSON. Las fechas son UTC.

La base cartográfica OpenStreetMap necesita conexión. Los controles, la tabla, las huellas y los snapshots funcionan sin ella; no se descarga ni precarga cartografía. El mapa representa disponibilidad SAR, no superficie de agua.

## Resultado principal

Sobre el punto representativo de Cerro Prieto se verificaron **2 productos validados** (27 y 30 de octubre de 2026), **20 provisionales** y **14 beta** (12 instantes únicos). La consulta amplia por caja devuelve 3, 29 y 22 respectivamente; los resultados adicionales no cubren necesariamente el punto.

Los dos validados pertenecen a tracks distintos. No constituyen todavía un par comparable para medir cambios. La existencia de metadatos no demuestra validez de píxeles ni nivel, volumen o superficie de agua.

Fuentes y evidencia exacta: [verificación NISAR](docs/nisar-verification.md). Consulta y reglas de esta entrega: [SPEC.md](SPEC.md).

## Actualizar y probar

```powershell
npm.cmd run refresh
npm.cmd run refresh -- cerro-prieto
npm.cmd test
```

La actualización guarda un JSON por presa en `data/`. Sólo reemplaza un snapshot completo cuando las tres colecciones responden completas. Ante una falla, el servidor conserva la última consulta y muestra su fecha y advertencia. Las colecciones y puntos están en `src/config.mjs`; las consultas incluyen paginación y conservan URLs, conteos y continuidad de búsqueda.

Las pruebas usan el ejecutor integrado de Node y no requieren red. Verifican conversión CMR/GeoJSON, cobertura espacial, fallas, paginación y preservación de evidencia. Para validar el catálogo actual hay que ejecutar además `npm.cmd run refresh` con conexión.

Verificación de esta entrega: 23 pruebas automatizadas aprobadas, 11 rutas HTTP respondieron 200 y las huellas normalizadas coincidieron con los snapshots de las tres presas. La sintaxis JavaScript y los espacios del diff también se revisaron. La revisión visual e interactiva en navegador quedó pendiente: Computer Use rechazó el acceso a Google Chrome por falta de autorización; no se afirma que esa revisión haya pasado.

## Alcance pendiente

No se descargaron los HDF5 científicos de varios GB ni se clasificaron píxeles. No hay indicadores hidrológicos simulados. La próxima etapa requiere un recorte georreferenciado, máscaras de validez, un polígono de embalse y clasificación evaluada con referencia independiente. [Flujo de procesamiento propuesto](docs/processing.md).

El Markdown privado enlazado en la conversación no pudo recuperarse; esta entrega se basa en el resumen compartido y fuentes primarias. No se ha validado aquí el reglamento ni una entrega final de Space Apps 2026.

## Cuentas y API keys

**No necesitas API keys para ejecutar este prototipo o actualizar CMR.** Para descargar los archivos científicos, crea o usa una cuenta gratuita en [NASA Earthdata Login](https://urs.earthdata.nasa.gov/), abre el enlace HDF5 de un producto y completa la autorización de ASF. Para un procesamiento Python posterior utiliza autenticación interactiva con `earthaccess.login()` siguiendo [la guía oficial](https://nisar-docs.asf.alaska.edu/earthaccess/). No introduzcas credenciales en el frontend ni las guardes en Git.
