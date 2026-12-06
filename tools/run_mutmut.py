"""Generated mutation testing of the helper's business rules with mutmut and pytest.

The canonical configuration is `[tool.mutmut]` in the repository's pyproject.toml, written against repository paths
(`helper/…`, `tests/unit/…`). mutmut cannot run against that layout directly. The helper's modules are flat (tests
`import citation_pricing`), and mutmut 3 names mutants by their path below `.`, `src/` or `source/`. Run at the
repository root, a mutant in `helper/citation_pricing.py` would be named `helper.citation_pricing`, and no test would
ever reach it.

This runner stages a mutation root in `build/mutmut/`:

- `src/` holds the helper's installed layout, from the runtime manifest's deploy list plus the vendored packages,
  exactly as a City PC receives it. Each mutant is named by its flat module.
- Links to the repository inputs the tests read: tests, tools, policy, app, docs, generated build inputs, version and
  package files, and the original helper sources for tests that read them as text. mutmut copies them into its
  `mutants/` directory and runs pytest there.
- A pyproject.toml with the root configuration, translated from `helper/` paths to `src/`.

The import path for the run puts the mutated `src/` first and never contains the original helper folder; child
processes see only the staged, unmutated `src/`. mutmut's own
clean run must pass before any mutant is tried, and a forced-fail run must fail.

Each group in `[tool.mutmut.groups]` names its files, the unit tests that exercise them, a minimum score and whether it
blocks. The score is killed / (killed + survived + timed out + suspicious), per module. Mutants on lines no selected
test executes are not created (`mutate_only_covered_lines`). A blocking group's module fails below the group minimum, or
below its recorded floor (`floors`) while it has not reached the minimum yet; a floor only records the measured score
and is removed once the module reaches the minimum. A group with `blocking = false` is scored and reported but never
fails the run.

`--changed-from REF` selects the grouped modules changed since REF, plus every module of a group whose selected tests
changed; a changed configuration or runner selects every module. `--module` narrows the run to named modules and
`--list-modules` prints the selection as JSON, so CI can mutate each module in its own job; `--combine` merges those
jobs' JSON reports and fails when a selected module has none. `--time-budget` stops mutmut after a set time and scores
the mutants tested by then; a module left with untested mutants is incomplete, which fails a blocking module and is
shown as partial for a report-only one. The summary is Markdown (`--summary`) and JSON (`--json`);
the exit code is 1 when a blocking module is below what it needs or a run is not trustworthy.

Requires mutmut and pytest from requirements-dev.txt and a test build (`DW_TEST_BUILD=1 python tools/build.py`).
"""

import argparse
import fnmatch
import json
import math
import os
import shutil
import signal
import subprocess
import sys
import tomllib
from fractions import Fraction
from pathlib import Path

import mutation_evidence as evidence

ROOT = Path(__file__).resolve().parents[1]
STAGE = ROOT / "build/mutmut"
LINKED = ("tests", "tools", "policy", "app", "docs", "helper", "version.json", "package.json", "CHANGELOG.md")
GENERATED = "build/generated"
BUILT = (GENERATED, "build/dist")  # test-build inputs and the built page some suites open
RESULTS = "build/test-results"  # suites write corpora here; a private folder, never the repository's
IMPORT_PATH = ("tools", "policy", "tests/unit", "tests/fixtures", GENERATED)
# mutmut's statuses (mutmut.stats.status_by_exit_code). A segfault or a type-check rejection is a detected mutant.
DETECTED = ("killed", "caught by type check", "segfault")
UNDETECTED = ("survived", "timeout", "suspicious")
UNCOVERED = "no tests"  # no selected test executes the line: reported, not scored
RUN_INPUTS = (
    "pyproject.toml",
    "tools/run_mutmut.py",
    "tools/mutation_evidence.py",
    ".github/workflows/mutation-testing.yml",
    "requirements-dev.txt",
    "requirements-bootstrap.txt",
    "package.json",
    "package-lock.json",
    "tools/build.py",
    "tools/project_layout.py",
    "tools/release_evidence.py",
    "tools/runtime-manifest.template.json",
    "helper/requirements-runtime.txt",
    "version.json",
    "helper/vendor/**",
    "policy/**",
    "tests/fixtures/**",
)
GUARD = "guard"  # staged folder holding the pytest plugin below
GUARD_PLUGIN = '''"""Fails the pytest session when a helper module was imported from anywhere but the mutated src/.

A suite that puts another copy of the helper on the import path (the repository's helper/, say) would make every later
import run unmutated code: its mutants could not be killed and its lines would drop out of the covered set. mutmut then
reports the run as untrustworthy instead of scoring it.
"""

import sys
from pathlib import Path

MODULES = {modules!r}
ALLOWED = Path({allowed!r})


def pytest_sessionfinish(session, exitstatus):
    wrong = sorted(
        f"{{name}} from {{module.__file__}}"
        for name in MODULES
        if (module := sys.modules.get(name)) is not None
        and getattr(module, "__file__", None)
        and not Path(module.__file__).resolve().is_relative_to(ALLOWED)
    )
    if wrong:
        print("\\nhelper modules imported from outside the mutated src/: " + "; ".join(wrong), file=sys.stderr)
        session.exitstatus = 1
'''


def check_group(name, group, root):
    if type(group.get("minimum")) not in (int, float) or not 0 < group["minimum"] <= 100:
        raise ValueError(f"group {name}: minimum must be a percentage")
    if not isinstance(group.get("blocking", True), bool):
        raise TypeError(f"group {name}: blocking must be true or false")
    for key in ("files", "tests"):
        if not group.get(key) or not all(isinstance(p, str) and (root / p).is_file() for p in group[key]):
            raise ValueError(f"group {name}: every entry in {key} must be an existing repository file")
    if not all(p.startswith("helper/") and p.endswith(".py") for p in group["files"]):
        raise ValueError(f"group {name}: mutated files must be helper modules")
    modules = {Path(p).stem for p in group["files"]}
    for module, floor in group.get("floors", {}).items():
        if module not in modules:
            raise ValueError(f"group {name}: floor for {module}, which the group does not mutate")
        if type(floor) not in (int, float) or not 0 < floor < group["minimum"]:
            raise ValueError(f"group {name}: the floor for {module} must be below the minimum; remove it once reached")


def configuration(root=ROOT):
    """The root [tool.mutmut] table and its groups, checked for the fields this runner relies on."""
    table = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["tool"]["mutmut"]
    groups = table.get("groups")
    if not isinstance(groups, dict) or not groups:
        raise ValueError("[tool.mutmut.groups] must name at least one group")
    for name, group in groups.items():
        check_group(name, group, root)
    claimed = [p for group in groups.values() for p in group["files"]]
    if len(claimed) != len(set(claimed)):
        raise ValueError("a helper module belongs to more than one group")
    return table, groups


def staged_name(path):
    return "src/" + path.removeprefix("helper/")


def stage(table, files, tests, root=ROOT, target=STAGE):
    """Build the mutation root: installed helper layout as src/, linked repository inputs and translated config."""
    if target.exists():
        shutil.rmtree(target)
    source = target / "src"
    source.mkdir(parents=True)
    manifest = json.loads((root / GENERATED / "runtime-manifest.json").read_text(encoding="utf-8"))
    expected = evidence.deployment_hashes(root, manifest)
    for name, relative in manifest["deploy"].items():
        destination = source / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / relative, destination)
    shutil.copytree(root / "helper/vendor", source / "vendor", ignore=shutil.ignore_patterns("__pycache__"), dirs_exist_ok=True)
    evidence.check_stage(source, expected)
    missing = [p for p in files if not (target / staged_name(p)).is_file()]
    if missing:
        raise ValueError("not deployed, so not mutated as installed: " + ", ".join(missing))
    for name in LINKED:
        (target / name).symlink_to(root / name)
    (target / "build").mkdir()
    for name in BUILT:
        (target / name).symlink_to(root / name)
    (target / RESULTS).mkdir()
    (target / RESULTS / ".keep").write_text("", encoding="utf-8")
    modules = sorted(Path(name).stem for name in manifest["deploy"] if "/" not in name and name.endswith(".py"))
    (target / GUARD).mkdir()
    (target / GUARD / "mutmut_guard.py").write_text(
        GUARD_PLUGIN.format(modules=modules, allowed=str((target / "mutants/src").resolve())), encoding="utf-8"
    )
    settings = {k: v for k, v in table.items() if k != "groups"}
    settings["pytest_add_cli_args"] = [*table.get("pytest_add_cli_args", []), "-p", "mutmut_guard"]
    settings.update(
        source_paths=["src"],
        only_mutate=[staged_name(p) for p in files],
        pytest_add_cli_args_test_selection=list(tests),
        also_copy=[n for n in LINKED if n != "tests"] + [*BUILT, RESULTS],
    )
    (target / "pyproject.toml").write_text("[tool.mutmut]\n" + "".join(f"{k} = {json.dumps(v)}\n" for k, v in settings.items()), encoding="utf-8")
    return target


def environment(target):
    # The staging links exist before Python starts. mutants/ does not, and an import-path entry that is missing at
    # startup is remembered as missing, so nothing would import from it. None of these entries holds a helper module.
    mutants = target / "mutants"
    # Last: the staged, unmutated helper, for suites that start a Python child process. mutmut puts the mutated copy
    # first in its own process only, so a child runs the original code and can never kill a mutant.
    path = os.pathsep.join([str(target / GUARD), *(str(target / p) for p in IMPORT_PATH), str(target / "src")])
    return {**os.environ, "PYTHONPATH": path, "DW_REPO_ROOT": str(mutants), "TZ": "America/Chicago", "PYTHONDONTWRITEBYTECODE": "1"}


def mutmut(target, *args, budget=None):
    """Run mutmut in the stage. With a budget in seconds, the whole process group is stopped when it runs out and
    None is returned; the mutants tested by then keep their results."""
    if os.name != "posix":
        raise RuntimeError("Generated mutation execution requires POSIX/Linux or WSL")
    command = [sys.executable, "-m", "mutmut", *args]
    with subprocess.Popen(
        command,
        cwd=target,
        env=environment(target),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        start_new_session=True,  # mutmut forks workers; the budget stops all of them
    ) as process:
        try:
            stdout, stderr = process.communicate(timeout=budget)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.communicate()
            return None
    return subprocess.CompletedProcess(command, process.returncode, stdout, stderr)


def statuses(target):
    """{mutant name: status} from mutmut's own results listing."""
    result = mutmut(target, "results", "--all", "true")
    if result.returncode:
        raise RuntimeError("mutmut results failed: " + result.stderr[-2000:])
    found = {}
    for line in result.stdout.splitlines():
        name, separator, status = line.strip().rpartition(": ")
        if separator and "__mutmut_" in name:
            found[name] = status.strip()
    return found


def module_of(name):
    return name.split(".x_", 1)[0].split(".xǁ", 1)[0]


def required_score(group, module):
    """A module's recorded floor while it is below the group minimum, otherwise the minimum."""
    return group.get("floors", {}).get(module, group["minimum"])


def status_score(group_name, group, module, counts):
    detected = sum(counts.get(s, 0) for s in DETECTED)
    scored = detected + sum(counts.get(s, 0) for s in UNDETECTED)
    unexpected = sorted(set(counts) - set(DETECTED) - set(UNDETECTED) - {UNCOVERED})
    required = required_score(group, module)
    return {
        "group": group_name,
        "blocking": group.get("blocking", True),
        "minimum": group["minimum"],
        "required": required,
        "counts": counts,
        "scored": scored,
        "score": round(100 * detected / scored, 1) if scored else None,
        "passed": not unexpected and scored > 0 and 100 * detected >= Fraction(str(required)) * scored,
        "unexpectedStatuses": unexpected,
    }


def module_scores(groups, results, files):
    """Per module: exact-count gate policy and display-only rounded percentages."""
    by_module = {}
    for name, status in results.items():
        by_module.setdefault(module_of(name), {}).setdefault(status, []).append(name)
    report = {}
    for group_name, group in groups.items():
        for path in group["files"]:
            if path not in files:
                continue
            module = Path(path).stem
            found = by_module.get(module, {})
            report[module] = status_score(group_name, group, module, {status: len(names) for status, names in sorted(found.items())})
            report[module]["notKilled"] = sorted((s, n) for s, names in found.items() if s not in DETECTED for n in names)
    return report


def verdict(modules):
    return all(m["passed"] or not m["blocking"] for m in modules.values())


def result_label(m):
    if m["passed"]:
        return "pass"
    if m["unexpectedStatuses"]:
        return "**INCOMPLETE**" if m["blocking"] else "incomplete (report only)"
    return "**FAIL**" if m["blocking"] else "below minimum (report only)"


def markdown(modules, base):
    lines = ["## Mutation testing (mutmut)", ""]
    lines.append(f"Scope: {'changes since `' + base + '`' if base else 'every grouped helper module'}.")
    lines += ["", "| Module | Group | Killed | Survived | Timed out | Suspicious | Not covered | Score | Required | Result |"]
    lines.append("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |")
    totals = {}
    for name, m in sorted(modules.items(), key=lambda item: (item[1]["group"], item[0])):
        c = m["counts"]
        detected = sum(c.get(s, 0) for s in DETECTED)
        score = "—" if m["score"] is None else f"{m['score']}%"
        required = f"{m['required']}%" + (" (recorded floor)" if m["required"] != m["minimum"] else "")
        lines.append(
            f"| `{name}` | {m['group']} | {detected} | {c.get('survived', 0)} | {c.get('timeout', 0)} | "
            f"{c.get('suspicious', 0)} | {c.get('no tests', 0)} | {score} | {required} | {result_label(m)} |"
        )
        total = totals.setdefault(m["group"], [0, 0])
        total[0] += detected
        total[1] += m["scored"]
    lines.append("")
    for group, (detected, scored) in totals.items():
        lines.append(f"- {group}: {detected} of {scored} scored mutants killed ({round(100 * detected / scored, 1) if scored else '—'}%).")
    for name, m in sorted(modules.items()):
        if m["unexpectedStatuses"]:
            left = ", ".join(f"{s} ({m['counts'][s]})" for s in m["unexpectedStatuses"])
            lines += ["", f"`{name}`: incomplete run, {left}; the score covers only the mutants tested."]
        shown = [n for s, n in m["notKilled"] if s != UNCOVERED]
        if shown:
            lines += ["", f"<details><summary>{name}: {len(shown)} mutants not killed</summary>", ""]
            lines += [f"- `{n}`" for n in shown[:200]]
            lines += ["", "Inspect one with `python tools/run_mutmut.py --show NAME`.", "</details>"]
    return "\n".join(lines) + "\n"


NOTHING = "## Mutation testing (mutmut)\n\nNo grouped helper module changed; nothing to mutate.\n"


def selected_files(groups, changed):
    """A changed module is mutated. A changed test, configuration or runner can weaken detection without touching a
    module, so it selects every module of the groups it affects."""
    if any(fnmatch.fnmatchcase(path, pattern) for path in changed for pattern in RUN_INPUTS):
        return [p for g in groups.values() for p in g["files"]]
    return [p for g in groups.values() for p in g["files"] if p in changed or set(g["tests"]) & changed]


def changed_files(base, root=ROOT):
    result = subprocess.run(["git", "diff", "--name-only", base + "...HEAD"], cwd=root, capture_output=True, text=True, encoding="utf-8", check=True)
    return {line.strip() for line in result.stdout.splitlines() if line.strip()}


def write(path, text):
    if path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def publish(modules, base, args, provenance=None):
    """Print and write the summary and JSON report; the exit code is the gate decision."""
    passed = verdict(modules)
    text = markdown(modules, base) if modules else NOTHING
    print(text)
    write(args.summary, text)
    report = evidence.envelope(modules, base, passed, provenance) if modules else {"passed": passed, "base": base, "modules": modules}
    write(args.json, json.dumps(report, indent=2) + "\n")
    return 0 if passed else 1


def receipt_module(name, value, group_name, group):
    if not isinstance(value, dict):
        raise TypeError("malformed mutation module: " + name)
    calculated = status_score(group_name, group, name, evidence.counts(value))
    for key, expected in calculated.items():
        if value.get(key) != expected:
            raise ValueError("inconsistent mutation receipt field: " + name + "." + key)
    calculated["notKilled"] = evidence.not_killed(name, value, DETECTED)
    return calculated


def checked_modules(report, groups):
    """Reapply current policy to counts; flags and rounded percentages are never authoritative."""
    known = {Path(p).stem: (group_name, group) for group_name, group in groups.items() for p in group["files"]}
    calculated = {}
    for name, value in report["modules"].items():
        if name not in known:
            raise ValueError("unknown mutation module: " + name)
        calculated[name] = receipt_module(name, value, *known[name])
    if report["passed"] is not verdict(calculated):
        raise ValueError("inconsistent mutation receipt verdict")
    return calculated


def combine(folder, expected, groups, provenance, base):
    """Require one consistent, current-source/current-run receipt for every selected module."""
    if not isinstance(expected, list) or not all(isinstance(name, str) for name in expected) or len(set(expected)) != len(expected):
        raise ValueError("expected modules must be distinct names")
    if not expected:
        return {}, base
    modules = {}
    for path in sorted(Path(folder).rglob("*.json")):
        report = json.loads(path.read_text(encoding="utf-8"))
        evidence.check_envelope(report, provenance, base)
        checked = checked_modules(report, groups)
        if set(modules) & set(checked):
            raise ValueError("duplicate mutation module receipt")
        modules.update(checked)
    missing = sorted(set(expected) - set(modules))
    if missing:
        raise SystemExit("no trustworthy mutation result for: " + ", ".join(missing))
    return {k: v for k, v in modules.items() if k in expected}, base


def selection(groups, args, parser):
    """The groups and files a run covers: --group, then --changed-from, then --module."""
    if args.group:
        unknown = set(args.group) - set(groups)
        if unknown:
            parser.error("unknown group: " + ", ".join(sorted(unknown)))
        groups = {k: v for k, v in groups.items() if k in args.group}
    files = [p for g in groups.values() for p in g["files"]]
    if args.changed_from:
        files = selected_files(groups, changed_files(args.changed_from))
    if args.module:
        unknown = set(args.module) - {Path(p).stem for g in groups.values() for p in g["files"]}
        if unknown:
            parser.error("not a grouped module: " + ", ".join(sorted(unknown)))
        files = [p for p in files if Path(p).stem in args.module]
    return groups, files


def run(target, args):
    """Run mutmut in the stage and return each mutant's status, or stop when the run cannot be trusted."""
    budget = args.time_budget * 60 if args.time_budget else None
    result = mutmut(target, "run", *(["--max-children", str(args.max_children)] if args.max_children else []), budget=budget)
    if result is not None and result.returncode:
        print(result.stdout[-4000:] + result.stderr[-4000:])
        raise SystemExit("mutmut did not complete a trustworthy run (clean or forced-fail run failed); no score is reported")
    found = statuses(target)
    if result is None and not set(found.values()) - {"not checked", UNCOVERED}:
        # mutmut tests mutants only after its clean and forced-fail runs succeed; none tested means neither is known.
        raise SystemExit("the time budget ran out before any mutant was tested; no score is reported")
    return found


def check_limits(args, parser):
    if args.time_budget is not None and (not math.isfinite(args.time_budget) or args.time_budget <= 0):
        parser.error("--time-budget must be a finite positive number of minutes")
    if args.max_children is not None and args.max_children <= 0:
        parser.error("--max-children must be a positive integer")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--group", action="append", help="run only this group (repeatable)")
    parser.add_argument("--module", action="append", help="run only this grouped module, by name (repeatable)")
    parser.add_argument("--changed-from", metavar="REF", help="run only grouped helper modules changed since REF")
    parser.add_argument("--list-modules", action="store_true", help="print the selected modules as JSON and exit")
    parser.add_argument("--combine", type=Path, metavar="DIR", help="merge the JSON reports under DIR instead of running")
    parser.add_argument("--expect", default="[]", help="with --combine: the JSON list of modules that must have a report")
    parser.add_argument("--summary", type=Path, help="write the Markdown summary here")
    parser.add_argument("--json", type=Path, help="write the JSON report here")
    parser.add_argument("--show", metavar="MUTANT", help="print one mutant's diff from the last run and exit")
    parser.add_argument("--max-children", type=int, help="parallel mutmut workers")
    parser.add_argument(
        "--time-budget",
        type=float,
        metavar="MINUTES",
        help="stop mutmut after this long; untested mutants leave their module incomplete, which fails a blocking module",
    )
    args = parser.parse_args(argv)
    check_limits(args, parser)
    if args.show:
        result = mutmut(STAGE, "show", args.show)
        print(result.stdout or result.stderr)
        return result.returncode
    evidence.output_path(args.summary, ROOT)
    if args.combine and args.json and args.json.resolve().is_relative_to(args.combine.resolve()):
        raise ValueError("combined output cannot be inside its input receipt folder")
    evidence.invalidate(args.json, ROOT)
    table, groups = configuration()
    if args.combine:
        provenance = evidence.context(ROOT)
        modules, base = combine(args.combine, json.loads(args.expect), groups, provenance, args.changed_from)
        if evidence.context(ROOT) != provenance:
            raise ValueError("mutation inputs changed while combining receipts")
        return publish(modules, base, args, provenance)
    groups, files = selection(groups, args, parser)
    if args.list_modules:
        print(json.dumps([Path(p).stem for p in files]))
        return 0
    if not files:
        return publish({}, args.changed_from, args)
    tests = sorted({t for g in groups.values() if set(g["files"]) & set(files) for t in g["tests"]})
    provenance = evidence.context(ROOT)
    evidence.check_installed(provenance)
    found = run(stage(table, files, tests), args)
    if evidence.context(ROOT) != provenance:
        raise ValueError("mutation inputs changed during the run; no score is reported")
    return publish(module_scores(groups, found, set(files)), args.changed_from, args, provenance)


if __name__ == "__main__":
    sys.exit(main())
