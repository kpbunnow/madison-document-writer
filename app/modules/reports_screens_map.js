// Report map: area shading, styles, areas, points and area toggling.
import { ReportsState } from "./state.js";
import { html as screen, raw } from "./screen_html.js";
import { reportsScreenTablePanel } from "./reports_screens_table.js";
import { reportsScreenOpenCase } from "./reports_screens_views.js";

export function reportAreaShading(z) {
  const areas = ReportsState.S.areas;
  return z ? areas && areas.zips && ReportsState.S.M.zipField : areas && areas.districts && ReportsState.S.M.distField;
}

export function reportShadingNote(res, shade, z) {
  if (res.area && shade) return "Shading is this report’s count by " + (z ? "ZIP code" : "district") + ". Click an area to filter to it.";
  return res.area ? "No " + (z ? "ZIP" : "district") + " outlines are available, so areas are not shaded (see Data and definitions)." : "";
}

export function reportsScreenMapPanel(services, r, res) {
  const pts = res.points.filter((c) => c.located),
    off = res.points.length - pts.length;
  const z = ReportsState.S.F.areaType === "zip",
    shade = reportAreaShading(z);
  return screen`<div class="legend">${raw(services.STATUSES.map((s) => screen`<span><i style="background:${String(services.STATUS_COL[s])}"></i>${String(s)}</span>`).join(""))}
      <span>${String(services.plural(pts.length, "case"))} on the map${String(off ? ", " + services.fmtNum(off) + " not located" : "")}.</span>
      <span>${raw(reportShadingNote(res, shade, z))}</span>
      <span class="seg" role="group" aria-label="Basemap"><button data-basemap="labels" aria-pressed="${String(ReportsState.S.basemap === "labels")}">Street names</button><button data-basemap="plain" aria-pressed="${String(ReportsState.S.basemap === "plain")}">No labels</button></span></div>
    <div id="map" role="region" aria-label="Map of ${raw(services.esc(r.label))}"></div><details class="map-table-alternative"><summary>Table alternative: all matching records, including unlocated cases</summary>${raw(reportsScreenTablePanel(services, res, r.label))}</details>`;
}

export function reportAreaStyle(services, { f, field, res, F, mx }) {
  const id = services.facts.areaIdOf(f, field),
    n = res.area[id] || 0,
    picked = F.areas.indexOf(id) >= 0;
  return {
    color: picked ? "#0E3F5E" : "#14567F",
    weight: picked ? 2.5 : 1,
    fillColor: "#14567F",
    fillOpacity: n ? 0.08 + 0.47 * (n / mx) : 0.02,
  };
}

export function clearReportsMap() {
  if (ReportsState.MAP) {
    try {
      ReportsState.MAP.remove();
    } catch {
      /* An already removed map needs no further cleanup; its reference is cleared below. */
    }
    ReportsState.MAP = null;
  }
}

export function drawReportAreas(services, LF, res, F) {
  const fc = F.areaType === "district" ? ReportsState.S.areas && ReportsState.S.areas.districts : ReportsState.S.areas && ReportsState.S.areas.zips;
  const field = F.areaType === "district" ? ReportsState.S.M.distField : ReportsState.S.M.zipField;
  if (!(fc && field && res.area)) return;
  const mx = Math.max(
    1,
    ...Object.keys(res.area)
      .filter((k) => k)
      .map((k) => res.area[k]),
  );
  LF.geoJSON(fc, {
    style: (f) => reportAreaStyle(services, { f, field, res, F, mx }),
    onEachFeature: (f, l) => {
      const id = services.facts.areaIdOf(f, field);
      l.bindTooltip(services.esc(services.facts.areaLabel(id) + ": " + services.fmtNum(res.area[id] || 0)), { sticky: true });
      l.on("click", () => {
        reportsScreenToggleArea(services, id);
      });
    },
  }).addTo(ReportsState.MAP);
}

export function drawReportPoints(services, LF, res) {
  const pts = res.points.filter((c) => c.located);
  pts.forEach((c) => {
    LF.circleMarker([c.lat, c.lon], {
      radius: 6,
      color: "#fff",
      weight: 1.5,
      fillColor: services.STATUS_COL[c.status] || "#4E6376",
      fillOpacity: 0.95,
    })
      .bindTooltip(services.esc(c.number + ", " + c.address + " (" + c.status + ")"))
      .on("click", () => {
        reportsScreenOpenCase(services, c.number);
      })
      .addTo(ReportsState.MAP);
  });
  if (pts.length) ReportsState.MAP.fitBounds(LF.latLngBounds(pts.map((c) => [c.lat, c.lon])).pad(0.15), { maxZoom: 16 });
}

export function reportsScreenDrawMap(services) {
  const el = document.getElementById("map");
  clearReportsMap();
  const LF = window.L;
  if (!el || !LF || !ReportsState.S.rep) return;
  try {
    const res = ReportsState.S.rep.res,
      F = ReportsState.S.F;
    ReportsState.MAP = LF.map(el, { preferCanvas: true }).setView([43.0747, -89.3842], 12);
    LF.tileLayer(services.TILE[ReportsState.S.basemap], { maxZoom: 19, minZoom: 3, attribution: "City of Madison" }).addTo(ReportsState.MAP);
    drawReportAreas(services, LF, res, F);
    drawReportPoints(services, LF, res);
  } catch (e) {
    el.innerHTML = screen`<div class="empty">The map could not be drawn (${raw(services.esc(e.message || e))}).</div>`;
  }
}

export function reportsScreenToggleArea(services, a) {
  const i = ReportsState.S.F.areas.indexOf(a);
  if (i >= 0) ReportsState.S.F.areas.splice(i, 1);
  else ReportsState.S.F.areas.push(a);
  ReportsState.S.savedId = "";
  ReportsState.S.drill = null;
  services.render();
}
