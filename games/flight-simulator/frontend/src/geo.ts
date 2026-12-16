export const R_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
/** Point at fraction f along the great circle between two points. */
export function interpolateGC(lat1: number, lon1: number, lat2: number, lon2: number, f: number): [number, number] {
  const d = haversineKm(lat1, lon1, lat2, lon2) / R_KM;
  if (d < 1e-9) return [lat1, lon1];
  const a = Math.sin((1 - f) * d) / Math.sin(d), b = Math.sin(f * d) / Math.sin(d);
  const x = a * Math.cos(rad(lat1)) * Math.cos(rad(lon1)) + b * Math.cos(rad(lat2)) * Math.cos(rad(lon2));
  const y = a * Math.cos(rad(lat1)) * Math.sin(rad(lon1)) + b * Math.cos(rad(lat2)) * Math.sin(rad(lon2));
  const z = a * Math.sin(rad(lat1)) + b * Math.sin(rad(lat2));
  return [deg(Math.atan2(z, Math.sqrt(x * x + y * y))), deg(Math.atan2(y, x))];
}
export const KT = 0.514444; // m/s per knot
export const FT = 0.3048;
export const NM_KM = 1.852;
