"""Read routes of the helper's request handler: lock status, workflow reads, snow letters, citation history, case lists, opening and resolving cases, Reports data, status, backups and catalog reviews.

The methods read server names through server when each request runs (the delegates below and the
`_server().name` reads), so tests that substitute those names on server reach them unchanged.
"""

from urllib.parse import parse_qs
from urllib.parse import urlsplit
import helper_session
import operations_helper
import workflow_helper


def _server():
    import server

    return server


def out_dir(*args, **kwargs):
    return _server().out_dir(*args, **kwargs)


def share_root(*args, **kwargs):
    return _server().share_root(*args, **kwargs)


class ReadRoutes:
    """Route methods mixed into server.Handler."""

    def _get_lock_status(self, route):
        try:
            return self._json(200, operations_helper.lock_status(_server().case_dir(), parse_qs(urlsplit(self.path).query).get("number", [""])[0]))
        except (ValueError, TypeError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})
        except OSError:
            return self._json(503, {"ok": False, "error": "Shared case folder unavailable"})

    def _get_workflow_reads(self, route):
        try:
            if route == "/outbox/list":
                result = workflow_helper.outbox_files(_server())
            else:
                result = workflow_helper.shared_views(_server().case_dir())
            return self._json(200, result)
        except (ValueError, TypeError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})
        except OSError:
            return self._json(503, {"ok": False, "error": "Shared folder unavailable"})

    def _get_snow_letter(self, route):
        import snow_rules

        refused = self._guard_read()
        if refused:
            return self._json(403, {"ok": False, "error": refused})
        try:
            return self._json(200, {"ok": True, "letter": snow_rules.validate_letter(snow_rules.read_letter(_server().case_dir()))})
        except (OSError, ValueError, TypeError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})

    def _get_citation_history(self, route):
        try:
            return self._json(200, _server().citation_history(_server().case_dir()))
        except (ValueError, TypeError, AttributeError, KeyError, RecursionError) as error:
            # The refusal names the shared case file an administrator must review.
            return self._json(400, {"ok": False, "error": _server().history_refusal(error)})
        except OSError:
            return self._json(503, {"ok": False, "error": "Shared citation history unavailable"})

    def _get_case_list(self, route):
        try:
            cd = _server().case_dir()
            if not cd.is_dir():
                raise OSError("The shared case folder is unavailable")
            files = [
                {"name": p.name, "size": p.stat().st_size, "mod": p.stat().st_mtime * 1000}
                for p in _server().plain_json_files(cd)
                if not p.name.startswith("_")
            ]
            return self._json(200, {"ok": True, "files": sorted(files, key=lambda p: p["mod"], reverse=True)})
        except Exception as error:
            return self._json(503, {"ok": False, "error": _server().public_message(error)})

    def _get_case_open(self, route):
        try:
            if not _server().case_dir().is_dir():
                # An unreachable share is not a missing case: say so, so the case is not taken to be deleted.
                return self._json(503, {"ok": False, "error": "The shared case folder is unavailable"})
            return self._json(200, _server().read_case(_server().case_dir(), parse_qs(urlsplit(self.path).query).get("name", [""])[0]))
        except FileNotFoundError:
            return self._json(404, {"ok": False, "missing": True, "error": "Case file not found"})
        except Exception as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})

    def _get_case_resolve(self, route):
        try:
            number = parse_qs(urlsplit(self.path).query).get("number", [""])[0]
            number_key = _server().case_number_key(number)
            folder = _server().case_dir()
            if not folder.is_dir():
                return self._json(503, {"ok": False, "error": "The shared case folder is unavailable"})
            names = [p.name for p in _server().plain_json_files(folder) if _server().case_file_key(p) == number_key]
            if not names:
                raise FileNotFoundError("Case file not found")
            if len(names) != 1:
                raise ValueError("Conflicting case files for this number")
            found = _server().read_case(_server().case_dir(), names[0])
            if _server().case_number_key(found["file"]["case"]["number"]) != number_key:
                raise ValueError("Case number differs from its filename")
            return self._json(200, found)
        except FileNotFoundError as error:
            return self._json(404, {"ok": False, "missing": True, "error": _server().public_message(error)})
        except OSError:
            return self._json(503, {"ok": False, "error": "The shared case folder is unavailable"})
        except Exception as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})

    def _get_reporting(self, route):
        try:
            if self.path.startswith("/reporting/index"):
                return self._json(200, _server().read_index())
            if self.path.startswith("/reporting/parcels"):
                with _server().CACHE_LOCK:
                    c = _server().read_cache()
                return self._json(
                    200,
                    {"ok": True, "parcels": {p: v for p, v in c["parcels"].items() if p not in c["missing"]}, "missing": sorted(c["missing"])},
                )
            if self.path.startswith("/reporting/areas"):
                return self._json(200, _server().read_areas())
        except Exception as e:
            return self._json(500, {"ok": False, "error": _server().public_message(e)})
        return self._json(404, {"ok": False, "error": "unknown endpoint"})

    def _get_status(self, route):
        if not self._has_token():
            answer = {"ok": True, "version": _server().HELPER_VERSION, "ready": True}
            challenge = parse_qs(urlsplit(self.path).query).get("challenge", [""])[0]
            if helper_session.CHALLENGE.fullmatch(challenge):
                # Proves possession of this user's session token without revealing it (see desktop_launch).
                answer["proof"] = helper_session.status_proof(_server().SESSION_TOKEN, challenge)
            return self._json(200, answer)
        status = {
            "ok": True,
            "version": _server().HELPER_VERSION,
            "caseStore": True,
            "caseDir": "",
            "caseReachable": False,
            "out": "",
            "outReachable": False,
            "outLocal": False,
            "outbox": 0,
            "chrome": bool(_server().find_chrome()),
            "outlook": bool(_server().find_outlook()),
            # The City case report lookup runs only on Windows; the program then opens on Import inspection.
            "caseLookup": _server().os.name == "nt",
        }
        try:
            folder = _server().case_dir()
            status.update(caseDir=str(folder), caseReachable=folder.is_dir())
        except OSError, ValueError:
            pass
        try:
            dest = out_dir()
            status.update(
                out=str(dest),
                outReachable=dest.is_dir(),
                outLocal=dest == _server().HERE / _server().OUTDIR_NAME and share_root() != _server().HERE,
                outbox=_server().outbox_count(),
            )
        except OSError, ValueError:
            pass
        status.update(operations_helper.health(_server()))
        return self._json(200, status)

    def _get_backup_list(self, route):
        try:
            return self._json(200, _server().backup_list())
        except Exception as error:
            return self._json(503, {"ok": False, "error": _server().public_message(error)})

    def _get_catalog_reviews(self, route):
        try:
            return self._json(200, {"ok": True, "events": _server().catalog_events()})
        except Exception as error:
            return self._json(503, {"ok": False, "error": _server().public_message(error)})
