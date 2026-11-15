"""Render an explicitly labelled evidence walkthrough, never a simulated UI recording."""
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from rasterio.features import rasterize
from rasterio.transform import from_bounds

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"
OUTPUT = PUBLIC / "media"
WIDTH, HEIGHT, FPS = 1280, 720, 24
BG = "#071321"
PANEL = "#102235"
WHITE = "#eef7fc"
MUTED = "#a9bfd0"
CYAN = "#51d7ed"
GREEN = "#32e0a6"
AMBER = "#f3bb70"
AREAS = [("cerro-prieto", "Cerro Prieto"), ("la-boca", "La Boca"), ("el-cuchillo", "El Cuchillo")]
FONT_DIR = Path("C:/Windows/Fonts")
INPUT_PATHS = [PUBLIC / "data" / name for name in ["sar/index.json", "hydrology/storage.json", "urban/index.json"]]


def font(size, bold=False):
    return ImageFont.truetype(str(FONT_DIR / ("seguisb.ttf" if bold else "segoeui.ttf")), size)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def asset(url):
    return PUBLIC / url.lstrip("/")


def text(draw, xy, value, size=24, fill=WHITE, bold=False):
    draw.text(xy, value, fill=fill, font=font(size, bold))


def wrapped(draw, xy, value, width, size=23, fill=MUTED, gap=8, bold=False):
    words, line, lines = value.split(), "", []
    face = font(size, bold)
    for word in words:
        candidate = (line + " " + word).strip()
        if draw.textlength(candidate, font=face) > width and line:
            lines.append(line)
            line = word
        else:
            line = candidate
    if line:
        lines.append(line)
    x, y = xy
    for line in lines:
        text(draw, (x, y), line, size, fill, bold)
        y += size + gap
    return y


def base(title, subtitle, source):
    image = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    text(draw, (48, 24), "AQUA PULSE", 24, CYAN, True)
    text(draw, (338, 29), "RECORRIDO DE EVIDENCIA · RESPALDO SIN CONEXIÓN", 17, MUTED)
    draw.line((48, 68, 1232, 68), fill="#284154", width=1)
    text(draw, (48, 91), title, 38, WHITE, True)
    wrapped(draw, (48, 145), subtitle, 1184, 21, MUTED, gap=5)
    draw.line((48, 658, 1232, 658), fill="#284154", width=1)
    wrapped(draw, (48, 670), source, 1090, 15, MUTED, gap=2)
    return image, draw


def contained(image, source, box):
    left, top, right, bottom = box
    thumb = source.convert("RGBA")
    thumb.thumbnail((right - left, bottom - top), Image.Resampling.LANCZOS)
    x, y = left + (right-left-thumb.width)//2, top + (bottom-top-thumb.height)//2
    image.paste(thumb, (x, y), thumb)


def evidence_radar(observation):
    source = Image.open(asset(observation["assets"]["radarImage"])).convert("RGBA")
    # Failed-quality masks are deliberately withheld from the walkthrough.
    if observation["quality"] == "failed_quality":
        return source
    geojson = load(asset(observation["assets"]["maskGeojson"]))
    south, west = observation["assets"]["bounds"][0]
    north, east = observation["assets"]["bounds"][1]
    geometries = [(feature["geometry"], 1) for feature in geojson.get("features", []) if feature.get("geometry")]
    if geometries:
        mask = rasterize(geometries, out_shape=(source.height, source.width),
                         transform=from_bounds(west, south, east, north, source.width, source.height), fill=0).astype(bool)
        overlay = np.zeros((source.height, source.width, 4), dtype="uint8")
        overlay[mask] = [57, 218, 239, 150]
        source = Image.alpha_composite(source, Image.fromarray(overlay))
    return source


def intro(urban):
    image, draw = base("El agua cambia. La evidencia también.",
        "Tres presas, un territorio y fuentes que se pueden comprobar.",
        "Sentinel-2: Contains modified Copernicus Sentinel data 2026 · ESA / Element 84. Recorte del proyecto.")
    satellite = next(layer for layer in urban["layers"] if layer["id"] == "satellite-monterrey")
    contained(image, Image.open(asset(satellite["url"])), (550, 203, 1232, 633))
    for y, title, detail in [(218, "OBSERVAR", "Imágenes SAR reales de 2022"), (324, "ENTENDER", "Volúmenes publicados por autoridades"),
                             (430, "CONTEXTUALIZAR", "Superficie construida estimada por GHSL")]:
        text(draw, (48, y), title, 18, CYAN, True)
        wrapped(draw, (48, y+35), detail, 450, 25, WHITE)
    text(draw, (560, 610), "Fondo óptico: " + satellite["date"][:10], 18, WHITE, True)
    return image


def contexts(urban):
    image, draw = base("La misma región. Fechas siempre visibles.",
        "Las imágenes ópticas aportan contexto. Cada una conserva su fecha real.",
        "Sentinel-2 L2A · Copernicus / ESA · COGs públicos: Element 84. No son imágenes del año 2022.")
    for index, (area_id, name) in enumerate(AREAS):
        x = 48 + index * 400
        draw.rounded_rectangle((x, 210, x+384, 622), radius=12, fill=PANEL)
        layer = next(layer for layer in urban["layers"] if layer["id"] == f"satellite-{area_id}")
        contained(image, Image.open(asset(layer["url"])), (x+12, 266, x+372, 568))
        text(draw, (x+18, 225), name, 26, WHITE, True)
        text(draw, (x+18, 584), layer["date"][:10] + " · contexto estático", 18, MUTED)
    return image


def radar_scene(sar, date, heading):
    image, draw = base(heading, f"Sentinel-1 · {date}. Cuerpo principal conectado de agua candidata; clasificación experimental sin validación independiente.",
        "Sentinel-1 RTC: ESA / Microsoft Planetary Computer · AOI histórica JRC GSW. Procesamiento AQUA PULSE.")
    for index, (area_id, name) in enumerate(AREAS):
        x = 48 + index * 400
        draw.rounded_rectangle((x, 210, x+384, 623), radius=12, fill=PANEL)
        observation = next(item for item in sar["observations"] if item["areaId"] == area_id and item["date"].startswith(date))
        text(draw, (x+18, 225), name, 25, WHITE, True)
        contained(image, evidence_radar(observation), (x+16, 268, x+368, 530))
        failed = observation["quality"] == "failed_quality" or observation["value"] is None
        if failed:
            text(draw, (x+18, 545), "ÁREA NO PUBLICADA", 22, AMBER, True)
            wrapped(draw, (x+18, 579), "Control de calidad no superado", 348, 17, MUTED)
        else:
            text(draw, (x+18, 542), f"{observation['value']:.2f} km²", 29, CYAN, True)
            text(draw, (x+18, 585), "Área candidata · no es volumen", 17, MUTED)
    return image


def storage_scene(storage):
    image, draw = base("El volumen viene de registros oficiales.",
        "Dos cortes publicados: 16 y 25 de junio de 2024. Sin rellenar fechas intermedias.",
        "Fuente: CONAGUA / SMN, Resumen anual de ciclones tropicales 2024, página 12. Unidad: hm³ = Mm³.")
    selected = [item for item in storage["observations"] if item["sourceId"] == "conagua-smn-cyclones-2024"]
    baseline, top = 564, 252
    text(draw, (48, 207), "ALMACENAMIENTO · hm³", 18, MUTED, True)
    for tick in [0, 250, 500, 750, 1000]:
        y = baseline - tick / 1000 * (baseline-top)
        draw.line((110, y, 1200, y), fill="#21384d", width=1)
        text(draw, (48, y-11), str(tick), 17, MUTED)
    for index, (area_id, name) in enumerate(AREAS):
        x = 185 + index * 360
        for offset, day, color in [(-32, "2024-06-16", "#44758f"), (62, "2024-06-25", CYAN)]:
            item = next(item for item in selected if item["areaId"] == area_id and item["date"] == day)
            bar_top = baseline - item["value"] / 1000 * (baseline-top)
            draw.rounded_rectangle((x+offset, bar_top, x+offset+68, baseline), radius=4, fill=color)
            text(draw, (x+offset-3, bar_top-31), f"{item['value']:.2f}", 18, WHITE, True)
        text(draw, (x-34, 585), name, 22, WHITE, True)
    draw.rectangle((880, 205, 897, 222), fill="#44758f"); text(draw, (905, 199), "16 junio", 18, MUTED)
    draw.rectangle((1055, 205, 1072, 222), fill=CYAN); text(draw, (1080, 199), "25 junio", 18, MUTED)
    return image


def urban_scene(urban):
    image, draw = base("Una ciudad que ocupa más superficie.",
        "GHSL: estimaciones históricas en el mismo rectángulo de estudio. No son el total oficial del AMM.",
        "GHSL R2023A · JRC / Unión Europea · CC BY 4.0 · Pesaresi & Politis 2023; Pesaresi et al. 2024.")
    for index, year in enumerate(["1975", "2020"]):
        x = 48 + index * 604
        observation = next(item for item in urban["observations"] if item["variable"] == "built_up_area" and item["date"][:4] == year)
        draw.rounded_rectangle((x, 210, x+580, 624), radius=12, fill=PANEL)
        contained(image, Image.open(asset(observation["assets"]["image"])), (x+15, 260, x+565, 559))
        text(draw, (x+20, 225), year, 28, WHITE, True)
        text(draw, (x+20, 575), f"{observation['value']:.2f} km²", 28, GREEN, True)
        text(draw, (x+225, 584), "superficie construida estimada", 17, MUTED)
    return image


def conclusion(sar, urban):
    counts = Counter(item["quality"] for item in sar["observations"])
    experimental = counts["processed_unvalidated"]
    failed = counts["failed_quality"]
    image, draw = base("Mostrar lo que sabemos. Señalar lo que falta.",
        "La trazabilidad forma parte del resultado, no es una nota escondida.",
        "Fuentes, métodos y evidencia: /data/sar/index.json · /data/hydrology/storage.json · /data/urban/index.json")
    rows = [("RADAR", f"{len(sar['observations'])} observaciones: {experimental} experimentales y {failed} sin área publicable.", CYAN),
            ("NISAR", "Disponibilidad de catálogo comprobada; píxeles científicos pendientes de acceso Earthdata.", MUTED),
            ("AGUA", "Área superficial y almacenamiento son variables distintas. No convertimos una en otra.", MUTED),
            ("SIGUIENTE PASO", "Validación independiente, más fechas comparables y escenarios con supuestos explícitos.", GREEN)]
    y = 220
    for label, description, color in rows:
        text(draw, (48, y), label, 18, color, True)
        y_end = wrapped(draw, (265, y-2), description, 925, 25, WHITE, gap=6)
        y = max(y+95, y_end+22)
    return image


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    sar, storage, urban = [load(path) for path in INPUT_PATHS]
    scenes = [
        ("01-intro", 10, intro(urban)),
        ("02-contexto-satelital", 12, contexts(urban)),
        ("03-sar-enero", 16, radar_scene(sar, "2022-01-09", "Enero de 2022 · una primera observación.")),
        ("04-sar-julio", 16, radar_scene(sar, "2022-07-20", "Julio de 2022 · también hay resultados rechazados.")),
        ("05-sar-noviembre", 16, radar_scene(sar, "2022-11-17", "Noviembre de 2022 · otra fecha, otra medición.")),
        ("06-almacenamiento-oficial", 16, storage_scene(storage)),
        ("07-superficie-construida", 16, urban_scene(urban)),
        ("08-limites-y-siguiente-paso", 12, conclusion(sar, urban)),
    ]
    duration = sum(seconds for _, seconds, _ in scenes)
    path = OUTPUT / "aqua-pulse-evidence-backup.mp4"
    writer = imageio_ffmpeg.write_frames(str(path), (WIDTH, HEIGHT), fps=FPS, codec="libx264", quality=7,
        output_params=["-preset", "fast", "-movflags", "+faststart"], ffmpeg_log_level="error")
    writer.send(None)
    elapsed = 0
    storyboard = []
    try:
        for index, (name, seconds, frame) in enumerate(scenes):
            frame.save(OUTPUT / f"{name}.jpg", quality=90)
            storyboard.append({"id": name, "start": elapsed, "duration": seconds, "poster": f"/media/{name}.jpg"})
            print(f"Encoding {name}: {seconds}s", flush=True)
            for second in range(seconds):
                current = frame.copy()
                draw = ImageDraw.Draw(current)
                text(draw, (1166, 670), f"{index+1}/{len(scenes)}", 17, MUTED)
                draw.rectangle((0, 714, WIDTH * (elapsed+second+1)/duration, 719), fill=CYAN)
                encoded = current.tobytes()
                for _ in range(FPS):
                    writer.send(encoded)
            elapsed += seconds
    finally:
        writer.close()
    manifest = {"schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
                "kind": "evidence_walkthrough_not_ui_recording", "audio": "none", "durationSeconds": duration,
                "width": WIDTH, "height": HEIGHT, "fps": FPS, "bytes": path.stat().st_size,
                "url": "/media/aqua-pulse-evidence-backup.mp4", "scenes": storyboard,
                "inputs": [{"path": str(p.relative_to(ROOT)).replace('\\','/'), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in INPUT_PATHS],
                "sarQualityCounts": dict(Counter(item["quality"] for item in sar["observations"])),
                "warnings": ["No UI recording is implied. Scientific imagery and derived graphics are rendered directly from project artifacts.",
                             "Masks are shown at their actual acquisitions; no intermediate mask interpolation.",
                             "Experimental areas are not validated reservoir measurements; failed areas are withheld.",
                             "Regenerate this video if an input manifest changes after quality review."]}
    (OUTPUT / "backup-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    assert 90 <= duration <= 120
    assert path.stat().st_size < 20 * 1024 * 1024
    print(f"Ready: {path.name}, {duration}s, {path.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()
