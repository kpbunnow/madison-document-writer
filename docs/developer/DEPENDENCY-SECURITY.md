# Dependency security

Living record of dependency security reviews, advisory applicability and monitoring. Each review is bound to the main
commit it started from. Release and helper identities are unchanged by dependency maintenance until a release is
separately assigned.

## Package roles, manifests and coupled updates

Living guidance. The SBOM (`python tools/sbom.py --check`) is the authoritative component list and count; the tables
below name roles and consumers, not totals.

| Manifest | Role | Installed where | Consumers | Update path |
| --- | --- | --- | --- | --- |
| `helper/requirements-runtime.txt` and `helper/vendor/` wheels | **Deployed** | City PCs, offline, from the vendored wheels | The helper: `rfc8785`, `usaddress` (with `python-crfsuite`, `probableparsing`) | Security alerts and security PRs only (Dependabot limit 0). A bump must replace the vendored wheels in the same PR and needs a release |
| `requirements-bootstrap.txt` | Development installer | Development machines and CI, before any other manifest | pip itself | Reviewed by hand whenever pip publishes a release (bundled urllib3) |
| `requirements-dev.txt` | Development | Development machines, CI, the full gate | Ruff, vulture, PyYAML and openpyxl tooling; Hypothesis property suites; the strict checker (`mypy`, `mypy_extensions`, `typing_extensions`, `librt`, `pathspec`, `ast_serialize`); mutmut and pytest with coverage.py | Dependabot `python-development` group, monthly, minor and patch |
| `tools/analysis-requirements.txt` | Analysis | A separate venv outside the checkout; never the gate | `tools/measure_maintainability.py` (Radon, mando), `tools/measure_coverage.py` (coverage.py) | Same group (directory `/tools`). `mando >= 0.8` is ignored while Radon 6.0.1 requires `<0.8` |
| `package-lock.json` | Development | Development machines and CI (`npm ci`) | ESLint, Prettier, TypeScript checks, Playwright. The page ships no npm code | Dependabot `npm-development` group, monthly |
| `app/assets/leaflet.*`, vendored rfc8785 source | **Deployed** (vendored) | Inside the page and helper | Map view; canonical JSON | By hand, with byte comparison against the upstream release |

**Coupled updates.** These packages move together or not at all:

- **Strict checker chain.** `mypy`, `mypy_extensions`, `typing_extensions`, `librt`, `pathspec` and `ast_serialize` are
  one unit. librt 0.17.0 requires `mypy_extensions>=1.2.0`; mypy 2.4.1 requires `librt>=0.16.0`, `pathspec>=1.0.0` and
  `ast_serialize>=0.12.1,<1.0.0`. Validate the unit together: `pip check`,
  the configured checker on the host and with `--platform win32`, and `tests/unit/audit_checked_python.py`. A mypy
  major version needs its own review of the checked cohort.
- **coverage.py.** It is pinned in both `requirements-dev.txt` (mutation runs) and `tools/analysis-requirements.txt`
  (diagnostic coverage). The two pins are kept equal on purpose, so both measurements use one collector.
  `audit_dependency_advisories.py` fails when any package pinned in both manifests differs. Confirm a collector update
  with `tools/measure_coverage.py --analysis-python <venv>` on representative suites, and compare with the previous pin.
- **Radon and mando.** Radon 6.0.1 requires `mando>=0.6,<0.8`; the Dependabot ignore rule stays until Radon changes.
- **Helper runtime and vendored wheels.** One PR, one release (above).

**Validation outside the checkout.** Install a proposed manifest into a disposable venv outside the repository:
hash-pinned bootstrap first, then `python -m pip install --require-hashes -r <manifest>`, then `pip check`. Never
disable hashes or fall back to a source build. If a package fails, keep its pin, record why, and land the rest.

**Monitoring.** Grouping stays monthly and nothing auto-merges. Every dependency PR, Dependabot's included, uses the
repository template; there is no bot exemption from the PR format check.

### Dependency PR checklist

When Dependabot opens a group, first bring main in with the update-branch API (never a force push). Then replace its
body with the five template sections, and keep the bot's release notes below them. Example:

```markdown
## Problem and resulting behavior

Monthly python-development group. | Package | From → to | Manifest | Role (deployed/development/analysis) |

## Scope and rule ownership

Manifests touched; coupled units (checker chain, coverage alignment, Radon/mando); deployed files untouched.

## Version decision

No identity change (or the release that carries a runtime change).

## Verification

- Reviewed head: <full SHA after update-branch>
- Targeted local checks: disposable-venv install with hashes; pip check; checker host + win32;
  audit_checked_python.py; property suites; coverage collector comparison; advisory check; npm audit.
- Delivery path / GitHub full gate / Toolchain / Coverage / Regression: as the template asks.

## Acceptance and readiness

Ready after Full gate, PR format, Windows recovery and CodeQL pass on the exact head. Merge is not deployment.

---

### Dependabot release notes (preserved)
```

**Dependabot alert reads.** `tools/check_dependency_advisories.py` reads every page of open alerts. It follows only
the cursor from GitHub's `rel="next"` link, and rebuilds the address on the fixed alert endpoint. Any other link, a
repeated link, more than 100 pages, or a malformed or failed page is reported as "not read completely", never as a
shorter list. The authenticated request never follows a redirect, and the token never appears in a message.

## 2026-12-07 review: mypy 2.x

Starting main: `25033ab3ff7bb5c1030190bdf1573b407105e0f1`. A deliberate major-version change, outside the Dependabot group
(which takes minor and patch updates only).

| Package | From → to | Manifest | Role |
| --- | --- | --- | --- |
| mypy | 1.19.1 → 2.4.1 | `requirements-dev.txt` | Development (checker chain) |
| pathspec | 0.12.1 → 1.1.1 | `requirements-dev.txt` | Development (checker chain; mypy 2 requires 1.x) |
| ast_serialize | new, 0.13.1 | `requirements-dev.txt` | Development (checker chain; new mypy 2 requirement, MIT, from the mypyc project) |

Hashes are every file PyPI publishes for each version; none is yanked. A hash-checked install of the whole manifest and
`pip check` succeeded. The configured strict checker found no issues on the host or with `--platform win32`, with no
deprecation warning and no configuration change, and `audit_checked_python.py` passed. The advisory check found nothing.
The SBOM gains one development component. Nothing deployed changes.

## 2026-12-07 review: Dependabot python-development group

Starting main: `9a160f7d6c144da3c2e5247a95e5a9d4a35a4abd`. Proposal: PR #651.

| Package | From → to | Manifest | Role |
| --- | --- | --- | --- |
| hypothesis | 6.170.17 → 6.170.27 | `requirements-dev.txt` | Development |
| mypy_extensions | 1.1.0 → 1.2.0 | `requirements-dev.txt` | Development (checker chain) |
| typing_extensions | 4.15.0 → 4.16.0 | `requirements-dev.txt` | Development (checker chain) |
| librt | 0.6.2 → 0.17.0 | `requirements-dev.txt` | Development (checker chain) |
| coverage | 7.17.5 → 7.18.0 | `tools/analysis-requirements.txt` | Analysis; now equal to the development pin |

**Validation** (Python 3.14.10, disposable venvs outside the checkout):

- Hash-checked installs of both manifests succeeded; `pip check` found no broken requirement.
- The strict checker found no issues on the host or with `--platform win32`; `audit_checked_python.py` passed.
- `audit_properties_helper.py` passed with Hypothesis 6.170.27.
- `tools/measure_coverage.py` on five representative suites gave identical figures with coverage 7.17.5 and 7.18.0, so
  the measurement method did not change. Radon 6.0.1 and mando 0.7.1 ran unchanged.

**Advisories.** `tools/check_dependency_advisories.py`: no findings and no unavailable source, for main and for the
proposal. `npm audit --package-lock-only`: 0. Dependabot alerts were **read** (HTTP 200), through the paginated
reader: 0 open, and 0 fixed or dismissed.

**Not changed.** The helper runtime, bootstrap pip, the npm lockfile, vendored files, mando (0.7.1), pathspec
(0.12.1) and mypy (1.19.1; the 2.x major needs its own review).

**SBOM.** `python tools/sbom.py --check` passes. The deployed component set is unchanged.

## 2026-12-05 SBOM, reachability and provenance review

Starting main: `8b73ed6258768d7d6cf078ec5ae81319e17f13de`. This is item 8 of the December 5 remaining-improvements
backlog, dependency half. No dependency is changed by this review.

**SBOM.** `python tools/sbom.py --check` writes a deterministic CycloneDX 1.6 document to
`build/sbom/madison-document-writer.cdx.json` (ignored by Git) and fails when the inventory is incomplete or
inconsistent. `tests/unit/audit_sbom.py` runs that check in every gate. The document had 201 components at this review.
Adding mutmut, pytest and their 16 dependencies for mutation testing ([MUTATION-TESTING.md](MUTATION-TESTING.md); one,
colorama, is installed on Windows only) brought it to 219, all development-only:

| Use           | Count | Contents                                                                                                                                                                                |
| ------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deployed`    |    13 | The four runtime-lock requirements and their four vendored wheels; vendored rfc8785 source; Leaflet 1.9.4 script and styles; the language-access font; CPython 3.14.10 |
| `development` |   198 | Every npm lockfile package (161); requirements-bootstrap and requirements-dev; Node.js 24.22.3; Chromium 159.0.8154.6 (revision 1255) driven by Playwright 1.65.2 |
| `analysis`    |     5 | tools/analysis-requirements.txt                                                                                                                                                       |
| `platform`    |     3 | Windows, Edge or Chrome, Outlook: City-provided and not pinned here                                                                                                                    |

Every npm entry carries its registry SHA-512, and every Python requirement carries the hashes its manifest requires.
Every vendored file carries its SHA-256.

**Actual reachable use.** These results are measured by the SBOM check, not assumed:

- The helper imports exactly two third-party modules, `rfc8785` and `usaddress`. Both are in the runtime lock, and
  `usaddress` brings `python-crfsuite` and `probableparsing`.
- No browser module imports a package. 1,251 import specifiers were read, and all are relative.
- The page therefore ships no npm code. The only third-party code in the bundle is vendored Leaflet.
- Every vendored wheel's SHA-256 is one the runtime lock allows, and every runtime requirement has its wheel.

**Advisories.** `npm audit` (lockfile, Node 24.22.3 / npm 11.19.1) reports 0 vulnerabilities across 161
packages. `tools/check_dependency_advisories.py` reports no findings and no unavailable source. This time the
Dependabot alerts **were read**, with the session's GitHub token: 0 open, and 0 in any state. Without a token the tool
still says "not read", never "clean".

**Provenance.**

| Item                                                    | Check                                                               | Result                                                                                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4 vendored wheels                                       | SHA-256 against PyPI's published digest for the same filename       | All four match. None is yanked. Upload dates: probableparsing 2016-12-19, rfc8785 2024-09-27, usaddress 2025-08-07, python-crfsuite (cp314 win_amd64) 2025-12-23             |
| Vendored rfc8785 source                                 | Byte comparison with the files inside the vendored wheel            | `__init__.py`, `_impl.py`, `py.typed` and LICENSE are identical                                                                                                             |
| `app/assets/leaflet.js`                                 | Byte comparison with `dist/leaflet.js` in the npm 1.9.4 tarball     | Identical. The tarball's SHA-512 equals the registry's published integrity. 1.9.4 is the current `latest` release                                                           |
| `app/assets/leaflet.css`                                | The same comparison                                                 | **Four declarations differ.** Three `url(images/…)` backgrounds and the legacy VML `behavior` are set to `none`, so the offline page requests no file that is not shipped. The SBOM records this as a local modification |
| `LEAFLET-LICENSE.txt`                                   | Comparison with the tarball's LICENSE                               | Identical                                                                                                                                                                   |
| npm registry signatures (`npm audit signatures`)        | Sigstore/TUF verification                                           | **Not checked: HTTP 403.** The container's network policy refuses the TUF metadata fetch. This is not a pass                                                                |
| Build provenance (SLSA attestations) for npm and PyPI   | —                                                                   | Not checked. It needs the same Sigstore infrastructure                                                                                                                      |

**Supported versions.**

- **Runtime lock.** All four runtime packages and pip 26.3 are the latest releases.
- **CPython.** 3.14.10 is the newest stable 3.14 patch.
- **Node.js.** 24.23.0 exists. It is not marked as a security release, so 24.22.3 stays until a release-maintenance
  change.
- **npm.** Every direct development dependency is current except prettier (3.10.1, latest 3.10.2). That is a
  formatting tool and a patch release with no advisory. It is left for a dependency PR with its own exact-head gate,
  because a formatter update can change formatting checks.
- **Python development and analysis.** These are behind: hypothesis, mypy (1.19.1, latest 2.4.1 — a major version),
  mypy_extensions, pathspec, typing_extensions, librt, mando and coverage. Dependabot's open PR #651 covers five of them
  (hypothesis, mypy-extensions, typing-extensions, librt, coverage). It needs the usual exact-head full gate. The mypy
  major upgrade needs its own review of the checked Python cohort. None of these is deployed, and none has an advisory.

Packaging and deployment remain separately authorized release work. This review changes no lockfile and no installed
file.

## 2026-12-05 review

Starting main: `aea46d12b195c5c518261d47db4793e98694c97b`.

Sources:
- `npm audit`: 2 findings, both in development-only transitive dependencies of ESLint 10.15.0.
- `tools/check_dependency_advisories.py`: no findings and no unavailable source. Dependabot alerts were not read,
  because no repository token was provided; that is not an empty alert list.

| Component | Before | After | Reason |
| --- | --- | --- | --- |
| cross-spawn (via ESLint, development only) | 7.0.6 | 7.1.2 | Critical: GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f, Windows command and argument injection (affects 7.0.0 to 7.1.0). 7.1.2 was published 2026-11-29. |
| minimatch (via ESLint, development only) | 11.0.9 | 11.0.10 | Low: GHSA-3924-r96c-gp9w, shared matcher cache-key weighting (affects 11.0.6 to 11.0.9). 11.0.10 was published 2026-11-30. |

Neither package is shipped: `node_modules` is used only by development and the gate. Neither is reachable from the
helper or the browser bundle. They were updated in `package-lock.json` only (`npm audit fix --package-lock-only`); no
other entry changed and neither release adds a dependency. After `npm ci`, `npm audit` reports 0 vulnerabilities and
ESLint passes over `app/assets/shared.js` and `app/modules`.

## 2026-11-27 review

Starting main: `68c5f0482d46a22dd6c9241b61d84b59591fa7cb`, after PR #564. All post-merge main checks (Program
verification, Windows interruption and recovery, Push on main) had passed.

Sources:
- `npm outdated` and `npm audit` (with and without development dependencies): 0 vulnerabilities.
- PyPI JSON: every pinned Python version, with the advisories PyPI records against it. None has any.
- The Node.js release index.
- CPython and `actions/python-versions` tags, read directly.
- `tools/check_dependency_advisories.py`: no findings and no unavailable source. Dependabot alerts were not read,
  because no repository token was provided; that is not an empty alert list.

| Component | Before | After | Reason |
| --- | --- | --- | --- |
| coverage (analysis manifest) | 7.17.4 | 7.17.5 | Compatible patch release, published 2026-11-23. All 119 PyPI SHA-256 hashes are pinned, and a fresh `--require-hashes` install from `requirements-bootstrap.txt` then `tools/analysis-requirements.txt` succeeded. |

Already current:
- Node 24.22.3, the newest Node 24 release and a security release.
- CPython 3.14.10 and its `actions/python-versions` build.
- pip 26.3, Playwright 1.65.1 and its Chromium. Only 1.66 alphas are newer.
- axe-core, esbuild, fast-check, globals, jsdom, Prettier and TypeScript.
- Every pinned development and runtime Python package except Hypothesis.

Deferred:
- **ESLint 10.16.0:** published 2026-11-27 16:23 UTC, less than an hour before this review.
- **Hypothesis 6.170.18 to 6.170.22:** all five were published 2026-11-27.

Neither carries a security fix that applies here. Adopting a release only hours old is a supply-chain exposure for no
benefit, so both are left for the next review.

Unchanged: mando stays at 0.7.1, because Radon 6.0.1 requires `mando>=0.6,<0.8` (0.8.2 is available).

## 2026-11-22 review

Starting main: `a4f25384d9ca63c4b6460a6d48de617095dc358c` (R85, helper 2026.11.16.86, build 86). All main checks had
passed.

The previous audit's evidence file (`DEPENDENCY-SECURITY-AUDIT-2026-11-22.json`) was not available in the review
environment, so every version and advisory below was rechecked from primary sources:
- **npm registry:** package metadata and `npm audit`;
- **PyPI JSON:** package metadata, including the advisories PyPI records against each exact version;
- **Node.js:** the release index and its signed checksums;
- **Git tags:** CPython, OpenSSL and `actions/python-versions`, read directly.

python.org, openssl-library.org and api.osv.dev were not reachable from the review environment, which is a network
policy limit. Findings that depend on them are marked as such.

### Batch 1: Node and pip installation tooling

| Component | Before | After | Reason |
| --- | --- | --- | --- |
| Node (CI `setup-node`) | 24.19.0 | 24.22.3 | Newest Node 24 (Krypton LTS) release, published 2026-11-10 and marked as a security release in the official index. 24.22.1 was also a security release. |
| pip (development and CI installs) | 26.2.2, from the CPython 3.14.10 bundle | 26.3 (`requirements-bootstrap.txt`, both PyPI SHA-256 hashes) | pip 26.2.2 vendors urllib3 2.7.0, which is affected by CVE-2026-97687, CVE-2026-97688 and CVE-2026-97689 (GHSA-8988-9cw3-xx77, GHSA-gh4c-6fx4-qh6g, GHSA-vxq7-64xx-v4gw; all fixed in 2.8.0). The vendored versions were read from the downloaded, hash-verified wheels: pip 26.3 vendors urllib3 2.8.0. |

How the changes are made:
- **pip is upgraded as a whole.** pip itself is upgraded; urllib3 is never installed standalone to replace pip's vendored
  copy.
- **Order in CI:** every CI job installs `requirements-bootstrap.txt` with `--require-hashes` and asserts pip 26.3 before
  it installs `requirements-dev.txt`. `tests/unit/audit_development_workflow.py` enforces this, the single exact Node pin,
  and the bootstrap's pip-only content.
- **Bootstrap exposure:** the bootstrap download itself is made with the runner's existing pip. The hash check, not the
  older pip's network code, guarantees which bytes are installed.

Applicability:
- **CI and developer installs** download from PyPI, so pip's urllib3 network code is reachable. The advisories cover
  HTTPS-proxy TLS settings and streaming decompression or chunk decoding. Hashes protect package integrity, but not
  memory or proxy-TLS behaviour, so the upgrade applies here.
- **City PCs** run `helper/install_runtime.py` with the PC's own `python -m pip`. For the official CPython 3.14.10 that is
  the bundled pip 26.2.2 (`Lib/ensurepip/_bundled/pip-26.2.2-py3-none-any.whl` at the `v3.14.10` tag). It runs with
  `--no-index --only-binary=:all: --require-hashes --find-links <local wheels>`, so it makes no HTTP request and
  urllib3's network code is not reached.
- **The installer is unchanged.** It keeps offline, binary-only, hash-checked installation and never updates itself
  online at startup.
- **Windows CI check:** the offline parser check now runs in a fresh `python -m venv`, seeded by CPython's own
  `ensurepip`, so CI keeps exercising the pip City PCs actually use rather than the bootstrapped tooling pip.

Not counted as exposure:
- pip's partial setuptools vendoring (`pip/_vendor/pkg_resources` only) and its pure-Python MessagePack copy. Advisories
  against other setuptools or msgpack code paths are not evidence that this code is reachable.

Verification:
- **Node 24.22.3:** the Linux x64 tarball matched `SHASUMS256.txt`, whose detached signature verified ("Good signature")
  against the Node release keys from `nodejs/release-keys`.
- **pip 26.3:** installed from `requirements-bootstrap.txt` with `--require-hashes`, then the hash-checked
  `requirements-dev.txt` installed under it, and `npm ci` succeeded on Node 24.22.3.

### Batch 2: browser automation and compatible development tools

| Component | Before | After | Reason |
| --- | --- | --- | --- |
| Playwright | 1.64.1 | 1.65.1 | Newest release. Its pinned Chromium moves with it. |
| Chromium (Playwright download) | 156.0.8078.4 (revision 1248) | 159.0.8154.6 (revision 1255) | Moves with Playwright; the CI browser cache key still derives from the installed Playwright version and the lockfile hash. |
| axe-core | 4.14.0 | 4.14.1 | Compatible patch release. |
| ESLint | 10.14.0 | 10.15.0 | Compatible minor release. |
| fast-check | 4.10.2 | 4.11.0 | Compatible minor release. |
| jsdom | 31.0.0 | 31.0.1 | Compatible patch release; its Node engine range includes Node 24.22.3. |
| Prettier | 3.9.10 | 3.10.1 | Compatible minor release; every maintained file is unchanged by it. |
| minimatch (through ESLint) | 11.0.1, forced by an `overrides` entry | 11.0.9, chosen by ESLint's own range | ESLint 10.15.0 and `@eslint/config-array` 0.23.6 now require `^11.0.5`. The development-only override, which forced a version below that range, is removed so the owning packages select it. |
| Hypothesis | 6.170.14 | 6.170.17 | Compatible patch release. |
| PyYAML | 6.0.3 | 6.0.4 | Compatible patch release. |
| Ruff | 0.17.3 | 0.17.6 | Compatible patch release. |
| coverage | 7.17.3 | 7.17.4 | Compatible patch release (analysis manifest). |

Unchanged:
- **mando 0.7.1:** stays below 0.8 because Radon 6.0.1 requires `mando>=0.6,<0.8`.
- **esbuild, globals, TypeScript and rrweb-cssom:** already the newest releases.
- **Other transitive packages:** follow their owning packages through the lockfile.

Advisories: `npm audit` reports no vulnerabilities, and PyPI records no advisory for any new or retained pinned version.
Python hashes are PyPI's published SHA-256 digests for every file of each release, sorted as before.

Compatibility finding:
- **Change:** Playwright 1.65 refuses to type into an inert element.
- **Effect:** One browser scenario typed a new case number into the Workspace page while the earlier import review was
  still open over it as a modal. A user cannot do that.
- **Fix:** The scenario now closes the review with Exit first, as `findInspections` already did before searching. All
  of the scenario's assertions are unchanged.

### Batch 3: Python runtime qualification

Result: Python stays at **3.14.10**, because there is no patched 3.14 release to qualify yet.

| Item | Finding (2026-11-22) |
| --- | --- |
| Newest CPython 3.14 | `v3.14.10` (2026-10-25). There is no `v3.14.11` tag, and the newest `actions/python-versions` build is 3.14.10. A scheduled release is not treated as available. |
| CVE-2026-119170 | A FIPS-only regression in 3.14.10. `Modules/_hashopenssl.c` stored the digest fetched for `usedforsecurity=True` (with the `-fips` property) and the one for `usedforsecurity=False` in each other's cache slots. Its NEWS entry says "This issue only affects Python 3.14.10". The fix (commit `7d9da92`, gh-160923, 2026-11-06) is on the 3.14 branch but in no release. |
| OpenSSL bundled with Windows CPython | 3.5.9 (`python/cpython-bin-deps` tag `openssl-bin-3.5.9`), the newest 3.5 release. The amd64 bundle contains `libcrypto-3.dll` and `libssl-3.dll` but no FIPS provider module. |
| Parser wheels | python-crfsuite 0.9.12 publishes `cp314-win_amd64`. A 3.14 maintenance release keeps the same ABI tag, so the vendored wheels would not need to change. |

What could be verified locally:
- **Same digests either way:** the bug changes which OpenSSL provider computes a digest, not its value. SHA-256 output from 3.14.10 is the standard value; the test vector `abc` gives `ba7816bf…`.
- **The local interpreter is not in FIPS mode:** `_hashlib.get_fips_mode()` returns 0 for CPython 3.14.10 with OpenSSL 3.5.9 on Linux.
- **Only SHA-256 with the default flag:** the helper uses `hashlib.sha256` with the default `usedforsecurity=True` and `hmac.compare_digest`. It uses no `usedforsecurity=False`, MD5 or SHA-1. Integrity hashes and canonicalization results are therefore unaffected on any PC.
- **Exposure needs FIPS mode:** on a FIPS-mode PC, 3.14.10 could compute those SHA-256 values through the non-FIPS provider, which is a compliance issue rather than a wrong value. Library code that asks for `usedforsecurity=False` could be refused.
- **What FIPS mode needs on Windows:** the official build ships no FIPS provider. OpenSSL FIPS mode in this Python therefore requires an installed OpenSSL FIPS module plus `OPENSSL_CONF`/`OPENSSL_MODULES` configuration that enables it. The Windows "Use FIPS compliant algorithms" policy does not switch Python's bundled OpenSSL into FIPS mode.

City IT checks that remain necessary (not verifiable here):
1. **Check FIPS mode on a City PC.** Run `python -c "import _hashlib; print(_hashlib.get_fips_mode())"` with the installed CPython 3.14.10. Also check whether `OPENSSL_CONF` or `OPENSSL_MODULES` is set system-wide or for staff accounts.
2. **If FIPS mode is required,** record it, and treat 3.14.10 as non-compliant for FIPS-validated hashing until 3.14.11 or later is released and qualified. Do not disable FIPS, swap OpenSSL DLLs or move to Python 3.15 to clear the advisory.
3. **When 3.14.11 is released,** qualify it like any runtime change:
   - pin `python-version` in CI;
   - rerun the exact-head gate, including the Windows offline parser installation;
   - record the release and its bundled OpenSSL;
   - confirm the installer still accepts the PC's CPython 3.14 x64.

   The scheduled advisory check reports a newer 3.14 maintenance release as a finding.

### actions/cache major upgrade (separate review)

| Component | Before | After | Reason |
| --- | --- | --- | --- |
| actions/cache | v5.1.0 `caa296126883cff596d87d8935842f9db880ef25` (comment `# v5`) | v6.1.0 `55cc8345863c7cc4c66a329aec7e433d2d1c52a9` | Newest release, verified against the `v6.1.0` tag. v6 is an ESM and toolkit migration with identical inputs, outputs and `node24` runtime; v6.1.0 also handles cache-write errors under a read-only token. The cache path and key are unchanged. A workflow audit now requires every action to be pinned to a full commit SHA with an exact-release comment. |

All other actions (checkout v7.0.1, setup-node v7.1.0, setup-python v7.1.0 and upload-artifact v7.0.2) were already the
newest releases.

### Batch 4: ongoing monitoring

Covered sources:

| Source | How it is monitored |
| --- | --- |
| Root `requirements-bootstrap.txt` and `requirements-dev.txt` | Dependabot pip (directory `/`), plus the weekly advisory check |
| `tools/analysis-requirements.txt` | Dependabot pip (directory `/tools`), plus the weekly advisory check. mando updates to 0.8 or later are ignored while Radon 6.0.1 requires `<0.8`. |
| `helper/requirements-runtime.txt` and its vendored Windows wheels | Dependabot pip (directory `/helper`) for security alerts and security update pull requests only. Routine version updates are off (limit 0), because a manifest bump without new vendored wheels would be incomplete. The weekly advisory check also covers it. |
| npm lockfile | Dependabot npm. Compatible development updates are grouped. The weekly `npm audit --package-lock-only` also covers it. |
| Vendored Leaflet (`app/assets/leaflet.js`, byte-identical to npm leaflet 1.9.4, the newest stable release) | The weekly check queries npm's advisory database for the version declared in the file |
| GitHub Actions | Dependabot github-actions, with minor and patch updates grouped. Workflow audits enforce full-SHA pins. |
| Node and CPython patch levels pinned in CI | The weekly check fails when a newer Node security release exists for the pinned major line, or a newer stable CPython maintenance release exists for the pinned minor series |

`.github/workflows/dependency-advisories.yml` runs `tools/check_dependency_advisories.py` and `npm audit`:
- **When it runs:** weekly, on demand, and after a dependency manifest changes on main. It does not run on pull requests and does not start the full gate, so it adds no redundant gate runs.
- **What it may do:** it is read-only. It never edits manifests, opens pull requests or suppresses a finding.
- **When it fails:** on any finding, and on any source it could not read. A source it could not read is reported as "NOT CHECKED", never as clean.
- **Runtime index validation:** Node and CPython release indexes must contain every pinned version before comparison. Empty, malformed or unrelated indexes and interrupted connections are unavailable evidence, never a clean runtime result.
- **Dependabot alerts:** the run's own token cannot read them: GitHub answers HTTP 403, and a December 7, 2026 trial with `security-events: read` still got 403. The check step therefore uses the repository secret `DEPENDABOT_ALERTS_TOKEN` when the owner adds one (a fine-grained token for this repository only, with only "Dependabot alerts: Read" and an expiry), and the run's token otherwise. The secret reaches that one step; the workflow never runs on pull requests. When GitHub refuses that read, the run reports that the alerts were not read and that this "is not an empty alert list". An empty list is reported only when GitHub actually returns one. On 2026-11-22 the repository's own API returned an empty open-alert list. Dependabot security updates are enabled.
- **Grouping:** compatible updates are grouped monthly, so routine maintenance opens few pull requests. Each one still needs the exact-head full gate. Security updates are not grouped.

Limits that remain:
- **Components bundled inside pip and CPython:** PyPI advisories are recorded against a package's own name and version, not against copies bundled inside other packages. pip's vendored urllib3 (batch 1) was found by reading the wheel. It is not reported by this check, and the bootstrap pin needs review whenever pip publishes a release.
- **CPython and OpenSSL advisories:** these are reached through releases and the Python and OpenSSL security pages, which were not reachable from the review environment. The check reports newer releases; it does not read CPython or OpenSSL advisories directly.
