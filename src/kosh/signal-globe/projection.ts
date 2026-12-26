export interface SignalLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}
type Point = [number, number, number];
const rad = Math.PI / 180;
function project(lat: number, lon: number, center: SignalLocation): Point {
  const a = lat * rad,
    b = (lon - center.longitude) * rad,
    c = center.latitude * rad;
  const side = Math.cos(a) * Math.sin(b);
  const up = Math.sin(a),
    front = Math.cos(a) * Math.cos(b);
  return [
    side,
    front * Math.sin(c) - up * Math.cos(c),
    front * Math.cos(c) + up * Math.sin(c),
  ];
}
/** Where `place` sits when `center` faces the viewer: x and y on a unit
 * disc (y down), z towards the viewer. */
export function facing(place: SignalLocation, center: SignalLocation): Point {
  return project(place.latitude, place.longitude, center);
}
const xy = (x: number, y: number) =>
  Math.round(1000 * x) / 10 + " " + Math.round(1000 * y) / 10;

// Rotate the origin to the viewer. Clip the latitude grid at the horizon.
// Group the dots into paths so a sphere never needs thousands of DOM nodes.
export function projection(
  center: SignalLocation,
  places: readonly SignalLocation[],
) {
  const dots = ["", "", ""];
  for (let lat = -87; lat <= 87; lat += 4) {
    const count = Math.round(94 * Math.cos(lat * rad));
    for (let i = 0; i < count; i++) {
      const [x, y, z] = project(lat, (i * 360) / count, center);
      if (z < 0) continue;
      const level = z > 0.7 ? 2 : z > 0.32 ? 1 : 0;
      dots[level] += "M" + xy(x, y) + "h.01";
    }
  }
  const routes = places
    .filter((p) => p.id !== center.id)
    .map((p) => {
      const [x, y, z] = project(p.latitude, p.longitude, center);
      const len = Math.hypot(x, y);
      const angle = Math.acos(Math.min(1, Math.max(-1, z)));
      const u = len > 0.0001 ? x / len : 1,
        v = len > 0.0001 ? y / len : 0;
      let arc = "M0 0";
      for (let i = 1; i <= 40; i++) {
        const f = i / 40;
        const d = Math.sin(angle * f) * (1 + 0.22 * Math.sin(Math.PI * f));
        const lift = 0.18 * Math.sin(f * Math.PI) * Math.sin(angle);
        arc += "L" + xy(u * d + v * lift, v * d - u * lift);
        if (angle * f > Math.PI / 2) break;
      }
      return {
        id: p.id,
        arc,
        x: Math.round(x * 1000) / 10,
        y: Math.round(y * 1000) / 10,
        visible: z >= 0,
      };
    });
  return { dots, routes };
}
