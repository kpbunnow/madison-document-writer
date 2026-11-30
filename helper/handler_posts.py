"""Write and lookup routes of the helper's request handler: session bootstrap, lock release and probes, workflow actions, address parsing, case lookups, inspector case lists, artifact reads, parcel lookups and administration.

The methods read server names through server when each request runs (the delegates below and the
`_server().name` reads), so tests that substitute those names on server reach them unchanged.
"""

import address_parser
import base64
import inspector_cases
import operations_helper
import workflow_helper


def _server():
    import server

    return server


def request_json(*args, **kwargs):
    return _server().request_json(*args, **kwargs)


def share_root(*args, **kwargs):
    return _server().share_root(*args, **kwargs)


class PostRoutes:
    """Route methods mixed into server.Handler."""

    def _administration_post(self, route):
        import admin_rules

        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 65536:
                raise ValueError("Invalid request size")
            data = request_json(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Expected JSON object")
            result = (
                admin_rules.authorize_override(_server().case_dir(), data)
                if route.endswith("deposit-override")
                else admin_rules.update_letter(_server().case_dir(), data)
            )
            return self._json(200, result)
        except (OSError, ValueError, TypeError, KeyError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})

    def _post_session_bootstrap(self, route):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 16 or request_json(self.rfile.read(size)) != {}:
                raise ValueError("Invalid bootstrap request")
        except ValueError, TypeError:
            return self._json(400, {"ok": False, "error": "Invalid bootstrap request"})
        return self._json(200, {"ok": True, "token": _server().SESSION_TOKEN, "bootstrap": _server().SESSION_BOOTSTRAP})

    def _post_lock_or_probe(self, route):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise ValueError("Invalid request size")
            data = request_json(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Expected JSON object")
            if route == "/locks/release":
                result = operations_helper.release_lock(_server().case_dir(), data)
            else:
                if data:
                    raise ValueError("No setup parameters expected")
                result = {
                    "ok": True,
                    "version": _server().HELPER_VERSION,
                    "chrome": bool(_server().find_chrome()),
                    "outlook": bool(_server().find_outlook()),
                    **operations_helper.health(_server(), True),
                }
            return self._json(200, result)
        except (ValueError, TypeError, KeyError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})
        except OSError, RuntimeError:
            return self._json(503, {"ok": False, "error": "Shared case folder unavailable; no lock released"})

    def _post_workflow(self, route):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 32768:
                raise ValueError("Invalid request size")
            data = request_json(self.rfile.read(size))
            if route == "/outbox/read":
                _, raw = workflow_helper.outbox_read(_server(), data)
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                return self.wfile.write(raw)
            if route == "/outbox/batch-sync":
                result = workflow_helper.sync_selected(_server(), data)
            elif route == "/reporting/views":
                result = workflow_helper.save_view(_server().case_dir(), data)
            else:
                result = workflow_helper.reminder_draft(_server(), data)
            return self._json(200, result)
        except (ValueError, TypeError, KeyError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})
        except OSError, RuntimeError:
            return self._json(503, {"ok": False, "error": "Operation unavailable; local work kept"})

    def _post_address_parse(self, route):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 12000:
                raise ValueError("Invalid address request size")
            data = request_json(self.rfile.read(n).decode("utf-8"))
            if not isinstance(data, dict) or set(data) != {"raw"}:
                raise ValueError("Expected only a raw mailing address")
            return self._json(200, {"ok": True, **address_parser.parse_address(data["raw"])})
        except ValueError, TypeError:
            return self._json(400, {"ok": False, "error": "Invalid local address parse request"})

    def _post_case_lookup(self, route):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 2048:
                return self._json(413, {"ok": False, "error": "Invalid lookup request size"})
            data = request_json(self.rfile.read(n).decode("utf-8"))
            if not isinstance(data, dict) or set(data) != {"caseNumber"}:
                raise ValueError("Expected only a caseNumber")
            return self._json(200, _server().lookup_case(share_root(), data["caseNumber"]))
        except _server().CaseLookupError as error:
            return self._json(error.status, {"ok": False, "error": _server().public_message(error)})
        except ValueError, TypeError:
            return self._json(400, {"ok": False, "error": "Invalid case lookup request"})
        except Exception:
            return self._json(503, {"ok": False, "error": "Case lookup is unavailable. Check the installation and retry; your work is kept."})

    def _post_inspector_cases(self, route):
        """The inspector list (empty body) or one inspector's open cases ({"inspector": name as listed}); read-only."""
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 2048:
                return self._json(413, {"ok": False, "error": "Invalid request size"})
            data = request_json(self.rfile.read(n).decode("utf-8"))
            if route in ("/inspector-cases/list", "/inspector-cases/names"):
                if data not in ({}, {"refresh": True}):
                    raise ValueError("Expected an empty request or refresh")
                if route == "/inspector-cases/names":
                    return self._json(200, inspector_cases.inspector_names(share_root(), refresh=bool(data)))
                return self._json(200, inspector_cases.inspectors(share_root(), refresh=bool(data)))
            if not isinstance(data, dict) or set(data) != {"inspector"}:
                raise ValueError("Expected only an inspector")
            return self._json(200, inspector_cases.open_cases(share_root(), data["inspector"], _server().case_dir()))
        except _server().CaseLookupError as error:
            return self._json(error.status, {"ok": False, "error": _server().public_message(error)})
        except ValueError, TypeError:
            return self._json(400, {"ok": False, "error": "Invalid open-case request"})
        except Exception:
            return self._json(503, {"ok": False, "error": "The open-case list is unavailable. Check the installation and retry; your work is kept."})

    def _post_artifact_read(self, route):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= 4096:
                raise ValueError("Invalid artifact request size")
            data = request_json(self.rfile.read(n).decode("utf-8"))
            if not isinstance(data, dict) or set(data) != {"filename", "sha256", "docId"}:
                raise ValueError("Invalid artifact request")
            path, raw = _server().verified_artifact(data["filename"], data["sha256"], data["docId"])
            if len(raw) > _server().MAX_BODY:
                raise ValueError("Archived PDF exceeds the response limit")
            return self._json(
                200,
                {
                    "ok": True,
                    "pdf": base64.b64encode(raw).decode("ascii"),
                    "sha256": data["sha256"],
                    "local": path.parent == _server().HERE / _server().OUTDIR_NAME,
                },
            )
        except (ValueError, TypeError, KeyError) as error:
            return self._json(400, {"ok": False, "error": _server().public_message(error)})
        except FileNotFoundError as error:
            return self._json(404, {"ok": False, "error": _server().public_message(error)})
        except Exception as error:
            return self._json(503, {"ok": False, "error": _server().public_message(error)})

    def _post_parcels(self, route):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 1024 * 1024:
                return self._json(413, {"ok": False, "error": "that request is not a parcel list"})
            try:
                data = request_json(self.rfile.read(n).decode("utf-8"))
            except ValueError:
                data = None
            if not isinstance(data, dict):
                return self._json(400, {"ok": False, "error": "Send a JSON object with a list of parcels."})
            ids = data.get("ids") or []
            if not isinstance(ids, list) or len(ids) > 5000:
                return self._json(400, {"ok": False, "error": "ids must be a list of parcels"})
            return self._json(200, _server().lookup_parcels(ids, bool(data.get("refresh"))))
        except Exception as e:
            return self._json(500, {"ok": False, "error": _server().public_message(e)})
