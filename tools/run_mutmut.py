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

Each group in `[tool.mutmut.groups]` names its files, the unit tests that exercise them and a minimum score. The score
is killed / (killed + survived + timed out + suspicious). Mutants on lines no selected test executes are reported
separately and not scored (`mutate_only_covered_lines`). A group with `blocking = false` is scored and reported but never
fails the run. `--changed-from REF` limits the run to grouped files changed
since REF, plus every file of a group whose selected tests changed; a changed configuration or runner selects every group. The summary is Markdown (`--summary`) and JSON (`--json`); the exit code is 1 when a group is below its
minimum or a run is not trustworthy.

Requires mutmut and pytest from requirements-dev.txt and a test build (`DW_TEST_BUILD=1 python tools/build.py`).
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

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
RUN_INPUTS = ("pyproject.toml", "tools/run_mutmut.py")


def configuration(root=ROOT):
    """The root [tool.mutmut] table and its groups, checked for the fields this runner relies on."""
    table = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["tool"]["mutmut"]
    groups = table.get("groups")
    if not isinstance(groups, dict) or not groups:
        raise ValueError("[tool.mutmut.groups] must name at least one group")
    for name, group in groups.items():
        if not isinstance(group.get("minimum"), (int, float)) or not 0 < group["minimum"] <= 100:
            raise ValueError(f"group {name}: minimum must be a percentage")
        if not isinstance(group.get("blocking", True), bool):
            raise TypeError(f"group {name}: blocking must be true or false")
        for key in ("files", "tests"):
            if not group.get(key) or not all(isinstance(p, str) and (root / p).is_file() for p in group[key]):
                raise ValueError(f"group {name}: every entry in {key} must be an existing repository file")
        if not all(p.startswith("helper/") and p.endswith(".py") for p in group["files"]):
            raise ValueError(f"group {name}: mutated files must be helper modules")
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
    for name, relative in manifest["deploy"].items():
        destination = source / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / relative, destination)
    shutil.copytree(root / "helper/vendor", source / "vendor", ignore=shutil.ignore_patterns("__pycache__"), dirs_exist_ok=True)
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
    settings = {k: v for k, v in table.items() if k != "groups"}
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
    path = os.pathsep.join([*(str(target / p) for p in IMPORT_PATH), str(target / "src")])
    return {**os.environ, "PYTHONPATH": path, "DW_REPO_ROOT": str(mutants), "TZ": "America/Chicago", "PYTHONDONTWRITEBYTECODE": "1"}


def mutmut(target, *args):
    command = [sys.executable, "-m", "mutmut", *args]
    return subprocess.run(
        command, check=False, cwd=target, env=environment(target), capture_output=True, text=True, encoding="utf-8", errors="replace"
    )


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


def group_scores(groups, results, files):
    """Per group: counts by status, scored total and score, for the files actually run."""
    by_module = {}
    for name, status in results.items():
        by_module.setdefault(module_of(name), {}).setdefault(status, []).append(name)
    report = {}
    for group_name, group in groups.items():
        counts, survivors = {}, []
        for path in group["files"]:
            if path not in files:
                continue
            for status, names in by_module.get(Path(path).stem, {}).items():
                counts[status] = counts.get(status, 0) + len(names)
                if status not in DETECTED:
                    survivors += [(status, n) for n in names]
        detected = sum(counts.get(s, 0) for s in DETECTED)
        scored = detected + sum(counts.get(s, 0) for s in UNDETECTED)
        unexpected = sorted(set(counts) - set(DETECTED) - set(UNDETECTED) - {UNCOVERED})
        score = round(100 * detected / scored, 1) if scored else None
        report[group_name] = {
            "minimum": group["minimum"],
            "blocking": group.get("blocking", True),
            "counts": dict(sorted(counts.items())),
            "scored": scored,
            "score": score,
            "passed": score is not None and score >= group["minimum"] and not unexpected,
            "unexpectedStatuses": unexpected,
            "notKilled": sorted(survivors),
            "files": [p for p in group["files"] if p in files],
        }
    return {k: v for k, v in report.items() if v["files"]}


def markdown(report, base):
    lines = ["## Mutation testing (mutmut)", ""]
    lines.append(f"Scope: {'changes since `' + base + '`' if base else 'every grouped helper module'}.")
    lines += ["", "| Group | Files | Killed | Survived | Timed out | Suspicious | Not covered | Score | Minimum | Result |"]
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |")
    for name, g in report.items():
        c = g["counts"]
        score = "—" if g["score"] is None else f"{g['score']}%"
        result = "pass" if g["passed"] else "**FAIL**" if g["blocking"] else "below minimum (report only)"
        lines.append(
            f"| {name} | {len(g['files'])} | {sum(c.get(s, 0) for s in DETECTED)} | {c.get('survived', 0)} | {c.get('timeout', 0)} | "
            f"{c.get('suspicious', 0)} | {c.get('no tests', 0)} | {score} | {g['minimum']}% | {result} |"
        )
    for name, g in report.items():
        if g["unexpectedStatuses"]:
            lines += ["", f"{name}: incomplete run, statuses {', '.join(g['unexpectedStatuses'])}; the score is not trusted."]
        shown = [n for s, n in g["notKilled"] if s != UNCOVERED]
        if shown:
            lines += ["", f"<details><summary>{name}: {len(shown)} mutants not killed</summary>", ""]
            lines += [f"- `{n}`" for n in shown[:200]]
            lines += ["", "Inspect one with `python tools/run_mutmut.py --show NAME`.", "</details>"]
    return "\n".join(lines) + "\n"


def selected_files(groups, changed):
    """A changed module is mutated. A changed test, configuration or runner can weaken detection without touching a
    module, so it selects every module of the groups it affects."""
    if changed & set(RUN_INPUTS):
        return [p for g in groups.values() for p in g["files"]]
    return [p for g in groups.values() for p in g["files"] if p in changed or set(g["tests"]) & changed]


def changed_files(base, root=ROOT):
    result = subprocess.run(["git", "diff", "--name-only", base + "...HEAD"], cwd=root, capture_output=True, text=True, encoding="utf-8", check=True)
    return {line.strip() for line in result.stdout.splitlines() if line.strip()}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--group", action="append", help="run only this group (repeatable)")
    parser.add_argument("--changed-from", metavar="REF", help="run only grouped helper modules changed since REF")
    parser.add_argument("--summary", type=Path, help="write the Markdown summary here")
    parser.add_argument("--json", type=Path, help="write the JSON report here")
    parser.add_argument("--show", metavar="MUTANT", help="print one mutant's diff from the last run and exit")
    parser.add_argument("--max-children", type=int, help="parallel mutmut workers")
    args = parser.parse_args(argv)
    if args.show:
        result = mutmut(STAGE, "show", args.show)
        print(result.stdout or result.stderr)
        return result.returncode
    table, groups = configuration()
    if args.group:
        unknown = set(args.group) - set(groups)
        if unknown:
            parser.error("unknown group: " + ", ".join(sorted(unknown)))
        groups = {k: v for k, v in groups.items() if k in args.group}
    files = [p for g in groups.values() for p in g["files"]]
    if args.changed_from:
        files = selected_files(groups, changed_files(args.changed_from))
    if not files:
        text = "## Mutation testing (mutmut)\n\nNo grouped helper module changed; nothing to mutate.\n"
        print(text)
        if args.summary:
            args.summary.write_text(text, encoding="utf-8")
        if args.json:
            args.json.write_text(json.dumps({"passed": True, "groups": {}}, indent=2) + "\n", encoding="utf-8")
        return 0
    tests = sorted({t for g in groups.values() if set(g["files"]) & set(files) for t in g["tests"]})
    target = stage(table, files, tests)
    run = mutmut(target, "run", *(["--max-children", str(args.max_children)] if args.max_children else []))
    output = run.stdout[-4000:] + run.stderr[-4000:]
    if run.returncode:
        print(output)
        raise SystemExit("mutmut did not complete a trustworthy run (clean or forced-fail run failed); no score is reported")
    report = group_scores(groups, statuses(target), set(files))
    passed = bool(report) and all(g["passed"] or not g["blocking"] for g in report.values())
    text = markdown(report, args.changed_from)
    print(text)
    if args.summary:
        args.summary.parent.mkdir(parents=True, exist_ok=True)
        args.summary.write_text(text, encoding="utf-8")
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps({"passed": passed, "base": args.changed_from, "groups": report}, indent=2) + "\n", encoding="utf-8")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
