"""Event replay for the reporting projection: event order, issued, visit, served, annotated, reconciled, recorded, filed, correction and void events. The exact mirror of the matching case_projection.js functions.

Names that tests substitute on case_projection are read through case_projection when each operation runs (the delegates
below and the `_case_projection().name` reads); case_projection re-exports every name defined here.
"""

from functools import cmp_to_key
from projection_values import UNDEF, clone, get, jeq, jlt, jor, jstr, truthy
import re


def _case_projection():
    import case_projection

    return case_projection


def date_ms(*args, **kwargs):
    return _case_projection().date_ms(*args, **kwargs)


class Replay:
    """Replay state. The browser mirror is replayEvents in app/modules/case_projection.js; change both together."""

    def __init__(self):
        self.docs, self.reins, self.voided = [], [], {}

    def find(self, key, value):
        return next((x for x in self.docs if jeq(get(x, key), value)), None)


def event_order(a, b):
    delta = (date_ms(get(a, "at")) or 0) - (date_ms(get(b, "at")) or 0)
    if delta:
        return -1 if delta < 0 else 1
    ai, bi = get(a, "id"), get(b, "id")
    return 0 if jeq(ai, bi) else -1 if jlt(ai, bi) else 1


def patch_visit(state, ev, patch):
    r = next((x for x in state.reins if jeq(get(x, "id"), get(patch, "id"))), None)
    if r is None:
        return
    r["date"] = get(patch, "date")
    r["time"] = get(patch, "time")
    results = dict(get(r, "results")) if isinstance(get(r, "results"), dict) else {}
    if isinstance(get(patch, "results"), dict):
        results.update(clone(patch["results"]))
    r["results"] = results
    r["amendedAt"] = get(ev, "at")
    r["amendedBy"] = get(ev, "by")


def apply_correction(state, ev, p, d):
    old = state.find("id", get(p, "replaces"))
    if old is not None:
        old["superseded"] = {"at": get(ev, "at"), "by": get(ev, "by"), "replacedBy": d.get("id", UNDEF), "reason": get(p, "reason")}
        if truthy(get(old, "void")):
            old["void"]["replacedBy"] = d.get("id", UNDEF)
    revision = dict(get(d, "revision")) if isinstance(get(d, "revision"), dict) else {}
    revision.update(at=get(ev, "at"), by=get(ev, "by"))
    d["revision"] = revision
    if truthy(get(p, "visitCorrection")):
        patch_visit(state, ev, p["visitCorrection"])


def replay_issued(state, ev, p, kind):
    d = clone(p["snapshot"])
    d["status"] = "Final"
    d["issuedAt"] = get(ev, "at")
    d["issuedBy"] = get(ev, "by")
    d["eventId"] = get(ev, "id")
    if truthy(get(p, "replaces")):
        d["replaces"] = p["replaces"]
    if kind == "correction.issued":
        apply_correction(state, ev, p, d)
    state.docs.append(d)


def replay_visit(state, ev, p):
    r = clone(p["reinspection"])
    r["recordedAt"] = get(ev, "at")
    r["eventId"] = get(ev, "id")
    state.reins.append(r)


def replay_served(d, ev, p):
    d["serviceRecords"] = jor(get(d, "serviceRecords"), [])
    d["serviceRecords"].append({**clone(p), "id": get(ev, "id"), "at": get(ev, "at"), "by": get(ev, "by")})


def replay_annotated(d, ev, p):
    d["annotations"] = jor(get(d, "annotations"), [])
    d["annotations"].append({"at": get(ev, "at"), "by": get(ev, "by"), "text": get(p, "text")})


def replay_reconciled(d, ev, p):
    d["reconciliation"] = {"at": get(ev, "at"), "by": get(ev, "by"), "reference": get(p, "reference")}


def replay_recorded(d, ev, p):
    d["accelaAt"] = get(ev, "at")
    d["accelaRef"] = jor(get(p, "reference"), "")


def replay_filed(d, ev, p):
    d["filedAt"] = get(ev, "at")
    d["filedRef"] = jor(get(p, "reference"), "")
    artifact = truthy(get(p, "sha256")) and truthy(get(p, "filename"))
    d["filedArtifact"] = {"filename": p["filename"], "sha256": p["sha256"]} if artifact else None


# Events that annotate an already replayed document; an unknown document or kind changes nothing.
DOCUMENT_EVENTS = {
    "document.served": replay_served,
    "document.annotated": replay_annotated,
    "document.reconciled": replay_reconciled,
    "document.recorded": replay_recorded,
    "document.filed": replay_filed,
}


def replay_document_event(state, ev, p, kind):
    apply = DOCUMENT_EVENTS.get(kind)
    if apply is None:
        return
    d = state.find("id", get(p, "docId"))
    if d is not None:
        apply(d, ev, p)


def replay_event(state, ev):
    p = jor(get(ev, "payload"), {})
    kind = jstr(get(ev, "type"))
    if re.search(r"\.issued$", kind) and truthy(get(p, "snapshot")):
        replay_issued(state, ev, p, kind)
    elif kind == "reinspection.recorded" and truthy(get(p, "reinspection")):
        replay_visit(state, ev, p)
    elif kind == "document.voided":
        state.voided[jstr(get(p, "docId"))] = {
            "reason": jor(get(p, "reason"), ""),
            "at": get(ev, "at"),
            "by": get(ev, "by"),
            "replacedBy": jor(get(p, "replacedBy"), ""),
        }
    else:
        replay_document_event(state, ev, p, kind)


def link_voids(docs, voided):
    for d in docs:
        if jstr(get(d, "id")) in voided:
            d["void"] = voided[jstr(get(d, "id"))]
    for d in docs:
        rep = next((x for x in docs if jeq(get(x, "replaces"), get(d, "id"))), None)
        if rep is not None and truthy(get(d, "void")) and not truthy(get(d["void"], "replacedBy")):
            d["void"]["replacedBy"] = get(rep, "id")


def replay_events(events):
    state = Replay()
    for ev in sorted(events or [], key=cmp_to_key(event_order)):
        replay_event(state, ev)
    link_voids(state.docs, state.voided)
    return list(reversed(state.docs)), state.reins


# ---- summarize ----
