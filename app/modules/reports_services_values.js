// Report value helpers: day counts, medians, street and owner keys, polygon tests, field detection and relative dates.
import { ReportsState } from "./state.js";

export function scopedDaysBetween(services, a, b) {
  if (!services.validISO(a) || !services.validISO(b)) return null;
  const p = a.split("-").map(Number),
    q = b.split("-").map(Number);
  return Math.round((Date.UTC(q[0], q[1] - 1, q[2]) - Date.UTC(p[0], p[1] - 1, p[2])) / 86400000);
}

export function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function scopedNormStreet(services, s) {
  const t = String(s || "")
    .toUpperCase()
    .replace(/\bP\.?\s*O\.?\s*BOX\b/g, "PO BOX")
    .replace(/\bPOBOX\b/g, "PO BOX")
    .replace(/#\s*/g, " UNIT ")
    .replace(/[^A-Z0-9 \/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t
    .split(" ")
    .map((w) => services.STREET_WORDS[w] || w)
    .join(" ")
    .replace(/\bUNIT UNIT\b/g, "UNIT");
}

export function addressOwnerKey(services, addr) {
  const lines = (addr || []).map((x) => String(x || "").trim()).filter(Boolean);
  if (lines.length < 2) return "";
  const zm = /(\d{5})(?:-\d{4})?\s*$/.exec(lines[lines.length - 1]);
  if (!zm) return "";
  for (let i = lines.length - 2; i >= 0; i--) {
    if (/^(\d|P\.?\s*O\.?\s*BOX\b|POBOX\b)/i.test(lines[i])) return scopedNormStreet(services, lines[i]) + "|" + zm[1];
  }
  return "";
}

export function ringHas(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1],
      xj = ring[j][0],
      yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-30) + xi) inside = !inside;
  }
  return inside;
}

export function polyHas(geom, x, y) {
  if (!geom) return false;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  return polys.some((p) => p && p.length && ringHas(p[0], x, y) && !p.slice(1).some((h) => ringHas(h, x, y)));
}

export function detectField(fc, kind) {
  const feats = (fc && fc.features) || [];
  if (!feats.length) return "";
  const names = Object.keys(feats[0].properties || {});
  const want = kind === "zip" ? /zip|postal/i : /ald|dist/i;
  const fits = kind === "zip" ? (v) => /^\d{5}$/.test(String(v).trim()) : (v) => /^\d{1,2}$/.test(String(v).trim()) && +v >= 1 && +v <= 40;
  return names.filter((n) => want.test(n)).find((n) => feats.every((f) => fits((f.properties || {})[n]))) || "";
}

export function scopedRelativeDates(services, mode) {
  const day = services.iso(new Date());
  if (mode === "month") return { from: day.slice(0, 7) + "-01", to: day, asOf: day };
  if (mode === "year") return { from: day.slice(0, 4) + "-01-01", to: day, asOf: day };
  if (mode === "today") return { from: day, to: day, asOf: day };
  if (mode === "all")
    return {
      from:
        ReportsState.S.M?.counted
          ?.map((c) => c.opened)
          .filter(services.validISO)
          .sort()[0] || day,
      to: day,
      asOf: day,
    };
  return null;
}
