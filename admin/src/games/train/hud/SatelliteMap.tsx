import { useEffect, useRef, useState } from 'react';

/**
 * Slippy-map style satellite view (Sentinel-2 cloudless imagery by EOX, CC BY-NC-SA 4.0 — non-commercial use;
 * attribution is shown on the map). Tiles are requested from tiles.maps.eox.at as the view changes.
 * The route and train are drawn as an SVG overlay in the same pixel space.
 */
export interface MapPoint { lat: number; lon: number; label: string; state: 'passed' | 'next' | 'future' }

const TILE = 256;
const MAX_ZOOM = 12;
const tileUrl = (z: number, x: number, y: number) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`;

function project(lat: number, lon: number, z: number) {
  const s = TILE * 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}

export function SatelliteMap({ points, train, heightRatio = 0.85 }: { points: MapPoint[]; train: { lat: number; lon: number }; heightRatio?: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 240, h: 200 });
  const [zoomOffset, setZoomOffset] = useState<number | null>(null); // null = fit whole route
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(80, el.clientWidth), h: Math.max(80, el.clientHeight) }));
    ro.observe(el);
    setSize({ w: Math.max(80, el.clientWidth), h: Math.max(80, el.clientHeight) });
    return () => ro.disconnect();
  }, []);

  // zoom that fits the whole route
  const lats = points.map((p) => p.lat), lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  let fitZ = MAX_ZOOM;
  for (let z = 3; z <= MAX_ZOOM; z++) {
    const a = project(maxLat, minLon, z), b = project(minLat, maxLon, z);
    if (b.x - a.x > size.w - 36 || b.y - a.y > size.h - 36) { fitZ = Math.max(3, z - 1); break; }
  }
  const z = zoomOffset === null ? fitZ : Math.max(3, Math.min(MAX_ZOOM, zoomOffset));
  const center = zoomOffset === null ? { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 } : train;
  const c = project(center.lat, center.lon, z);
  const left = c.x - size.w / 2, top = c.y - size.h / 2;
  const toView = (lat: number, lon: number) => { const p = project(lat, lon, z); return { x: p.x - left, y: p.y - top }; };

  const x0 = Math.floor(left / TILE), x1 = Math.floor((left + size.w) / TILE);
  const y0 = Math.max(0, Math.floor(top / TILE)), y1 = Math.min(2 ** z - 1, Math.floor((top + size.h) / TILE));
  const tiles: Array<{ k: string; url: string; x: number; y: number }> = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const wrapX = ((tx % 2 ** z) + 2 ** z) % 2 ** z;
    tiles.push({ k: `${z}/${tx}/${ty}`, url: tileUrl(z, wrapX, ty), x: tx * TILE - left, y: ty * TILE - top });
  }

  const route = points.map((p) => toView(p.lat, p.lon));
  const path = route.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const tr = toView(train.lat, train.lon);
  const doneIdx = points.findIndex((p) => p.state === 'next');
  const done = route.slice(0, doneIdx < 0 ? route.length : doneIdx).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ` L${tr.x.toFixed(1)} ${tr.y.toFixed(1)}`;

  return (
    <div className="sim-sat" ref={ref} style={{ aspectRatio: String(1 / heightRatio) }}>
      <div className="sim-sat-tiles">
        {tiles.map((t) => (
          <img key={t.k} src={t.url} alt="" draggable={false} style={{ left: t.x, top: t.y }} onError={() => setFailed((n) => n + 1)} />
        ))}
      </div>
      <svg className="sim-sat-svg" viewBox={`0 0 ${size.w} ${size.h}`} width={size.w} height={size.h}>
        <path d={path} className="sat-line" />
        <path d={done} className="sat-line done" />
        {route.map((p, i) => (
          <g key={points[i].label + i}>
            <circle cx={p.x} cy={p.y} r={points[i].state === 'next' ? 4.5 : 3.2} className={`sat-stn ${points[i].state}`} />
            {(zoomOffset !== null || i === 0 || i === route.length - 1 || points[i].state === 'next') && (
              <text x={p.x + 6} y={p.y - 5} className="sat-lbl">{points[i].label}</text>
            )}
          </g>
        ))}
        <g transform={`translate(${tr.x} ${tr.y})`}><circle r="9" className="sat-halo" /><circle r="5" className="sat-train" /></g>
      </svg>
      <div className="sim-map-zoom">
        <button type="button" title="Zoom in" onClick={() => setZoomOffset(Math.min(MAX_ZOOM, (zoomOffset ?? fitZ) + 1))}>+</button>
        <button type="button" title="Zoom out (back to full route)" onClick={() => setZoomOffset(zoomOffset !== null && zoomOffset - 1 > fitZ ? zoomOffset - 1 : null)}>−</button>
      </div>
      {failed > 3 && <div className="sim-sat-off">Satellite tiles unavailable (offline?)</div>}
      <span className="sim-map-n">N</span>
      <span className="sim-sat-attr">Sentinel-2 cloudless © EOX (CC BY-NC-SA)</span>
    </div>
  );
}
