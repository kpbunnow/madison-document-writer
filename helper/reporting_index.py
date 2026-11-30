"""Reports data: reading and verifying the shared reporting index, City parcel lookups with their local cache, and alder district areas.

Names that tests substitute on server are read through server when each operation runs (the delegates
below and the `_server().name` reads); server re-exports every name defined here.
"""

from case_store import case_number_key, case_file_key
from json_numbers import finite_json, finite_values
from pathlib import Path
from plain_files import plain_json_files
from reporting_reads import ordered_reads, SummaryInputs
from urllib.parse import urlencode
import case_integrity
import case_projection
import hashlib
import index_validation
import json, time
import parcel_history
import re
import trusted_connections


def _server():
    import server

    return server


def share_root(*args, **kwargs):
    return _server().share_root(*args, **kwargs)


CASE_DIR_NAME = "Case JSON Files"
GIS_DIR_NAME = "Reporting GIS"
# The city's public parcel layer. Each parcel carries its alder district and
# building district; outSR=4326 returns latitude and longitude.
PARCEL_QUERY = "https://maps.cityofmadison.com/arcgis/rest/services/Public/OPEN_DATA2/MapServer/0/query"
# Alder district outlines, from the city's open-data hub. Not verified from
# the build machine: override in Reporting GIS/settings.json, or drop an
# alder-districts.geojson into Reporting GIS and it is used instead.
DISTRICTS_URL = "https://opendata.arcgis.com/datasets/81039877861c40a1857b2e7634951e04_10.geojson"


def case_dir():
    env = _server().os.environ.get("DW_CASE_DIR")
    return Path(env) if env else share_root() / CASE_DIR_NAME


def gis_dir():
    d = share_root() / GIS_DIR_NAME
    d.mkdir(parents=True, exist_ok=True)
    return d


def settings():
    f = _server().gis_dir() / "settings.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except OSError, ValueError:
        return {}


def norm_parcel(p):
    d = re.sub(r"[\s-]", "", str(p or ""))
    return d if re.fullmatch(r"[0-9]{12}", d) else ""


def projection_mismatch(summary, summary_sha256, record_value):
    """Fields where a summary differs from the projection of its verified case.

    A match depends only on the exact summary bytes and case bytes (sourceRevision is
    already proven equal to the case hash), so matching pairs are remembered for this
    helper process. Integrity is still verified on every request."""
    key = (summary_sha256, summary.get("sourceRevision"))
    with _server().PROJECTION_LOCK:
        if key in _server().PROJECTION_MATCHES:
            return []
    try:
        fields = case_projection.mismatched_fields(summary, record_value)
    except Exception:  # summarize() could not have written any summary for this case
        return ["case could not be projected"]
    if not fields:
        with _server().PROJECTION_LOCK:
            if len(_server().PROJECTION_MATCHES) >= 20000:
                _server().PROJECTION_MATCHES.clear()
            _server().PROJECTION_MATCHES[key] = True
    return fields


def _index_read_input(path, inputs, files):
    # Speculative reads only. Identity, duplicate, revision and chain checks
    # remain in their original order on this request's consuming thread.
    try:
        summary_raw, summary = inputs.read(path)
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
        return path, None, None, error
    if isinstance(summary, dict):
        summary["__raw_sha256"] = hashlib.sha256(summary_raw).hexdigest()
    raw, error = None, None
    if isinstance(summary, dict) and isinstance(summary.get("case"), dict):
        try:
            matches = files.get(case_number_key(summary["case"].get("number")), [])
            if len(matches) == 1:
                raw = _server().read_plain_bytes(matches[0])
        except (OSError, ValueError, TypeError, KeyError, RecursionError) as problem:
            error = problem
    return path, summary, raw, error


def _index_verified_summary(p, summary, raw, read_error, *, files, seen, duplicates, cd, context, out, mismatched):
    if summary is None and read_error:
        raise read_error
    summary_sha256 = summary.pop("__raw_sha256", None) if isinstance(summary, dict) else None
    number, casefile = index_validation.summary_casefile(summary, files, seen, duplicates, case_number_key)
    if read_error:
        raise read_error
    record_value = json.loads(raw)
    if not isinstance(record_value, dict) or not isinstance(record_value.get("case", {}), dict):
        raise ValueError("case file is not a case record")
    if case_number_key(record_value.get("case", {}).get("number")) != number:
        raise ValueError("case file identity mismatch")
    if summary.get("sourceRevision") != hashlib.sha256(raw).hexdigest():
        out["stale"].append(casefile.name)
        return None
    status = case_integrity.verify_record(record_value, cd, context=context)
    if not status["valid"]:
        raise ValueError(status["label"])
    # The verified case is the authority for reportable facts: a summary naming the
    # current revision is used only if it equals the projection of that case. Earlier
    # summary formats pass through to Reports, which excludes them as earlier-format.
    if case_projection.used_by_reports(summary):
        fields = projection_mismatch(summary, summary_sha256, record_value)
        if fields:
            out["mismatched"].append("%s (%s; differs in %s)" % (p.name, casefile.name, ", ".join(fields)))
            mismatched.add(casefile.name)
            return None
    elif not finite_values(summary):
        # An earlier-format summary reaches Reports unprojected; NaN or Infinity in it would make the whole index
        # unreadable to the browser, so it is refused and named like any unreadable summary.
        raise ValueError("Summary numbers must be finite")
    summary["integrity"] = status
    return number, summary


def read_index(read_workers=4):
    """Every summary, and every case file whose summary is absent or older."""
    cd = _server().case_dir()
    out = {
        "ok": True,
        "caseDir": str(cd),
        "summaries": [],
        "unreadable": [],
        "missing": [],
        "stale": [],
        "mismatched": [],
        "readAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    if not cd.is_dir():
        out.update(ok=False, error="the case folder %s cannot be reached" % cd)
        return out
    by_number, files, seen, duplicates, mismatched = {}, {}, set(), set(), set()
    for path in sorted(plain_json_files(cd)):
        if not path.name.startswith("_"):
            files.setdefault(case_file_key(path), []).append(path)
    inputs = SummaryInputs(lambda path: path.read_bytes())
    try:
        context = case_integrity.VerificationContext(cd, summary_workers=read_workers, summary_reader=inputs.read_context)
    except (OSError, ValueError, TypeError, KeyError) as error:
        out.update(ok=False, error="Retained integrity evidence could not be verified: " + str(error))
        return out

    def read_input(path):
        return _index_read_input(path, inputs, files)

    for p, summary, raw, read_error in ordered_reads(sorted(context.summary_paths), read_input, read_workers):
        try:
            accepted = _index_verified_summary(
                p,
                summary,
                raw,
                read_error,
                files=files,
                seen=seen,
                duplicates=duplicates,
                cd=cd,
                context=context,
                out=out,
                mismatched=mismatched,
            )
            if accepted is not None:
                number, summary = accepted
                by_number[number] = summary
        except (OSError, ValueError, TypeError, KeyError, AttributeError, IndexError, RecursionError) as error:
            out["unreadable"].append("%s (%s)" % (p.name, error))
    return index_validation.finish(out, by_number, duplicates, mismatched, files)


def fetch_json(url, timeout=25):
    return trusted_connections.fetch_json(url, timeout)


def ring_centroid(ring):
    """Area-weighted centroid of one ring of [lon, lat] points, and its area."""
    a = cx = cy = 0.0
    for i in range(len(ring) - 1):
        x0, y0 = ring[i][0], ring[i][1]
        x1, y1 = ring[i + 1][0], ring[i + 1][1]
        f = x0 * y1 - x1 * y0
        a += f
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    if abs(a) < 1e-15:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return (sum(xs) / len(xs), sum(ys) / len(ys)), 0.0
    return (cx / (3 * a), cy / (3 * a)), abs(a) / 2


def centroid(geom):
    """Centroid of a GeoJSON polygon or multipolygon; holes are ignored and a
    multipart parcel takes the centroid of its largest part."""
    if not geom:
        return None
    polys = [geom["coordinates"]] if geom.get("type") == "Polygon" else geom.get("coordinates") if geom.get("type") == "MultiPolygon" else []
    best = None
    for poly in polys:
        if not poly or len(poly[0]) < 3:
            continue
        c, a = ring_centroid(poly[0])
        if best is None or a > best[1]:
            best = (c, a)
    return {"lon": round(best[0][0], 7), "lat": round(best[0][1], 7)} if best else None


class ParcelResults(dict):
    def __init__(self):
        super().__init__()
        self.failed = []
        self.errors = []


def city_parcels(ids):
    """{parcel: record} for the ids the city layer knows. Raises on a network
    failure so the caller can say so rather than caching an absence."""
    found = ParcelResults()
    url = settings().get("parcelQueryUrl") or PARCEL_QUERY
    for i in range(0, len(ids), _server().PARCEL_BATCH):
        chunk = ids[i : i + _server().PARCEL_BATCH]
        q = urlencode(
            {
                "where": "Parcel IN (%s)" % ",".join("'%s'" % x for x in chunk),
                "outFields": "Parcel,Address,AlderDistrict,BuildingDistrict",
                "returnGeometry": "true",
                "outSR": "4326",
                "f": "geojson",
            }
        )
        try:
            data = _server().fetch_json(url + "?" + q)
            if "error" in data:
                raise RuntimeError("the parcel layer answered: %s" % data["error"])
        except Exception as exc:
            found.failed.extend(chunk)
            found.errors.append(str(exc))
            continue
        for ft in data.get("features") or []:
            pr = ft.get("properties") or {}
            pid = norm_parcel(pr.get("Parcel"))
            if not pid:
                continue
            c = centroid(ft.get("geometry"))
            found[pid] = {
                "address": pr.get("Address") or "",
                "alder": pr.get("AlderDistrict"),
                "building": pr.get("BuildingDistrict"),
                "lat": c["lat"] if c else None,
                "lon": c["lon"] if c else None,
            }
    return found


def cache_path():
    return _server().gis_dir() / "parcels.json"


def read_cache():
    try:
        c = finite_json(_server().cache_path().read_text(encoding="utf-8"), "Parcel cache numbers must be finite")
        if isinstance(c, dict) and c.get("format") == "madison-parcel-cache" and all(isinstance(c.get(k, {}), dict) for k in ("parcels", "missing")):
            c.setdefault("parcels", {})
            c.setdefault("missing", {})
            c["parcels"] = {
                pid: entry
                for pid, entry in c["parcels"].items()
                if isinstance(entry, dict) and isinstance(entry.get("history"), list) and all(isinstance(h, dict) for h in entry["history"])
            }
            return c
    except OSError, ValueError, RecursionError:
        pass
    return {"format": "madison-parcel-cache", "parcels": {}, "missing": {}}


def write_cache(c):
    target = _server().cache_path()
    _server().atomic_write(target, json.dumps(c, indent=1).encode("utf-8"))


def lookup_parcels(ids, refresh=False):
    """The history of each parcel's district and location. An entry is added
    only when something changed, so the first entry is the parcel as it was
    first seen and the last is the parcel as it is now."""
    today = time.strftime("%Y-%m-%d")
    want, bad = parcel_history.requests(ids, norm_parcel)
    with _server().CACHE_LOCK, _server().file_lock(_server().gis_dir(), "parcel-cache"):
        c = _server().read_cache()
        need = parcel_history.needed(c, want, refresh, today)
        error, got = "", None
        if need:
            try:
                got = _server().city_parcels(need)
            except Exception as e:
                got, error = None, "the city parcel layer could not be reached (%s)" % e
            if got is not None:
                failed = set(getattr(got, "failed", []))
                if failed:
                    error = "The city parcel layer could not be reached for some batches: " + "; ".join(got.errors)
                parcel_history.merge_results(c, need, got, failed, today)
                _server().write_cache(c)
        return parcel_history.response(c, want, bad, error, got)


def read_areas():
    """Outline layers for shading. A file dropped into Reporting GIS always
    wins; the district outlines are otherwise downloaded once and kept."""
    g = _server().gis_dir()
    out = {"ok": True, "districts": None, "zips": None, "notes": []}
    dfile = g / "alder-districts.geojson"
    if not dfile.exists():
        url = settings().get("districtsUrl") or DISTRICTS_URL
        try:
            data = _server().fetch_json(url, timeout=40)
            if data.get("type") != "FeatureCollection":
                raise ValueError("the answer was not a GeoJSON feature collection")
            with _server().file_lock(g, "alder-districts"):
                if not dfile.exists():
                    _server().atomic_write(dfile, json.dumps(data).encode("utf-8"))
        except Exception as e:
            out["notes"].append("District outlines are not available (%s). Put an alder-districts.geojson in %s to shade districts." % (e, g))
    for key, name in (("districts", "alder-districts.geojson"), ("zips", "zip-codes.geojson")):
        f = g / name
        if f.exists():
            try:
                out[key] = json.loads(f.read_text(encoding="utf-8"))
                out[key + "Date"] = time.strftime("%Y-%m-%d", time.localtime(f.stat().st_mtime))
            except (OSError, ValueError) as e:
                out["notes"].append("%s could not be read (%s)" % (name, e))
    return out
