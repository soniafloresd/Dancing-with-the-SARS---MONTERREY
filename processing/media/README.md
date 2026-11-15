# Offline evidence walkthrough

This is a video assembled from actual source imagery, masks and data artifacts. It is explicitly labelled **Recorrido de evidencia · respaldo sin conexión** and is not a screen recording or simulation of the app.

```powershell
.venv/Scripts/python processing/media/build_backup.py
```

Dependencies: Pillow, numpy, rasterio, imageio-ffmpeg. `imageio-ffmpeg` supplies its packaged FFmpeg executable; no system configuration changes are required. Output is a silent 114-second 1280×720 H.264 MP4 with still evidence frames and a progress strip. It includes actual Sentinel-1 dates, dated Sentinel-2 context, directly PDF-verified CONAGUA storage records and GHSL historical epochs. Masks are never interpolated. Failed-quality areas are withheld.

The output manifest records hashes of the input indexes and quality counts. Regenerate after source/quality changes; reviewers must check that the hashes still match before presentation. Do not present the satellite context images from 2026 as imagery from the 2022 radar acquisitions.

The app also includes separate official NISAR GCOV false-color previews from NASA GIBS/ASF in `public/data/sar/nisar-browse.json`: Cerro Prieto and El Cuchillo on 2026-10-30, La Boca on 2026-11-06. These are real RGB visualizations, labelled **NISAR · vista previa, sin área derivada**, with project quality `visualization_only`. Source collection maturity is `validated`; this does not validate a water classification. Blue pixels are not necessarily water, and the display grid is not a verified native scientific resolution. No backscatter values or water areas are derived from the previews.

The current MP4 does not contain those NISAR images. Its closing statement about verified catalog availability and pending authenticated access to scientific pixels remains accurate. Adding the separate previews does not require regenerating the existing video or changing its input hashes.

Source credits appear in the video; complete URLs, exact source IDs, methods and quality flags remain in the corresponding JSON indexes. The pitch and fallback instructions are in `docs/PITCH.md` and `docs/DEMO.md`.
