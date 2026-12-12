function validRing(ring) {
  if (!Array.isArray(ring) || ring.length < 4 || !ring.every(point => Array.isArray(point)
    && point.length === 2 && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) return false;
  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return false;
  const twiceArea = ring.slice(1).reduce((sum, point, index) => sum
    + ring[index][0] * point[1] - point[0] * ring[index][1], 0);
  return Math.abs(twiceArea) > 1e-12;
}

// CMR serializes polygon coordinates latitude-first, unlike GeoJSON.
export function cmrGeometry(entry) {
  if (!Array.isArray(entry?.polygons)) return null;
  const polygons = [];
  for (const group of entry.polygons ?? []) {
    for (const text of Array.isArray(group) ? group : [group]) {
      if (typeof text !== 'string' || !text.trim()) continue;
      const values = text.trim().split(/\s+/).map(Number);
      if (values.length < 6 || values.length % 2 || values.some(v => !Number.isFinite(v))) continue;
      const ring = [];
      for (let i = 0; i < values.length; i += 2) ring.push([values[i + 1], values[i]]);
      if (ring.some(([lon, lat]) => Math.abs(lon) > 180 || Math.abs(lat) > 90)) continue;
      if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push([...ring[0]]);
      if (!validRing(ring)) continue;
      polygons.push([ring]);
    }
  }
  if (!polygons.length) return null;
  return polygons.length === 1 ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
}

function insideRing(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (Math.abs(cross) < 1e-10 && x >= Math.min(xi, xj) && x <= Math.max(xi, xj)
      && y >= Math.min(yi, yj) && y <= Math.max(yi, yj)) return true;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Local planar test is appropriate for these small footprints in Nuevo León.
// This is metadata coverage, not a valid-pixel mask or global geodesic algorithm.
export function coversPoint(geometry, point) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return null;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(polygons) || !polygons.length || !polygons.every(rings => Array.isArray(rings)
    && rings.length > 0 && rings.every(validRing))) return null;
  return polygons.some(rings => insideRing(rings[0], point) && !rings.slice(1).some(ring => insideRing(ring, point)));
}
