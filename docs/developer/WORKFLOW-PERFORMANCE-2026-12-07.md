# Inspector workflow performance, December 7, 2026

Diagnostic measurement of four inspector workflows on main `31e82832c6c351259b857e81a98712b0d5953420`, using
synthetic data and the existing serial tools. Each run ran alone, one after another, never alongside a browser gate.
This is not gate or release evidence, and it does not measure City PCs, SMB shares, SQL, GIS or Outlook.

Toolchain: Linux x64 container, Node 24.22.3, Python 3.14.10, Playwright 1.65.2, Chromium 159.0.8154.6.

## Results

| Workflow | Tool and workload | Result |
| --- | --- | --- |
| Open workspace | `profile_workspace_opening.cjs`; production page, IndexedDB restore and Workspace render; 3 trials per size | Median ready time: 195 ms (100 cases), 741 ms (1,000), 1,331 ms (3,000; trials 1,035–2,129 ms). Render alone: 8, 73 and 263 ms |
| Edit, preview, review, return | `soak_workspace.cjs --minutes 0 --pace-ms 0`; 120 cycles per size; all resource and edit checks passed | Median cycle: 116 ms (5 cases), 127 ms (50), 196 ms (500); 90th percentile 161, 156, 255 ms |
| Import | Same run; each checkpoint repeats the retained Official Notice, Citation and refused Compliance import scenarios, including their assertions and accessibility check | Median 470–558 ms per checkpoint (range 433–732 ms) at every workspace size |
| Reports and open-case lists (browser) | Same run; Reports peer renders every catalog report and exports CSV from synthetic data | Median 92–145 ms per checkpoint |
| Reports and open-case lists (helper) | `compare_reporting_reads.py`, main against itself, 4 paired rounds; the projection cache is cleared before each timed read | 600 cases: Reports 0.40–0.45 s, open-case due dates 0.48–0.49 s. 3,000 cases: Reports 2.24 s, due dates 2.52–2.61 s |

The paired main-against-main helper runs differ by up to 15% per round with identical source, so smaller
differences in a later comparison are noise.

## Bottleneck review

- **Open workspace.** The 3,000-case median matches the 1,489 ms recorded after the earlier optimization in
  [WORKSPACE-PERFORMANCE.md](WORKSPACE-PERFORMANCE.md). No function has a dominant share of the CPU profile: the
  largest named items are `querySelectorAll` (7%) and `paintWorkspace` (7%). No change made.
- **Edit/preview cycle.** Grows from 116 to 196 ms as the workspace grows 100-fold. The earlier repaint work in
  [CASE-WORK-STREAMLINING.md](CASE-WORK-STREAMLINING.md) already covers this path. No change made.
- **Import.** Flat across workspace sizes and includes test assertions. No change made.
- **Helper Reports read at 3,000 cases.** The slowest workflow measured. Earlier read work is in
  [REPORT-READ-PERFORMANCE.md](REPORT-READ-PERFORMANCE.md).
  - Profile: about 40% of profiled time is canonical JSON (RFC 8785) serialization in
    `case_projection.mismatched_fields`, which compares each cached summary with its verified case.
  - Upper bound: replacing that comparison with a no-op for measurement only reduced the cold read from a median
    of 1.86 s to 1.25 s.
  - That cost applies only to the first read of each summary per helper process, because matches are cached. A
    repeated read took 1.31 s.
  - The repeated read is dominated by integrity verification, which runs on every request by design.
  - A faster comparison path would have to reproduce exactly how canonical JSON treats booleans and numbers, large
    integers and malformed strings. Getting that wrong would let a wrong cached summary be accepted. A saving of at
    most 0.6 s, once per launch, does not justify that risk. No change made.

**No optimization was made.** None of the four workflows showed a bottleneck worth the compatibility or integrity
risk of changing it. Before/after figures for the earlier optimizations remain in the documents linked above.

## Limits

- `profile_case_work.cjs` compares the specific before/after pair from the earlier repaint change. Its pagination
  counts are fixed to that pair, so a main-against-main run fails its assertion by design and produces no
  measurement. The edit/preview figures above come from the soak run instead.
- Workspace-opening trials vary by up to a factor of two at 3,000 cases in this shared container; use medians.
- Native Windows, SMB latency, cold disk caches and City hardware are not measured. These remain acceptance work in
  [ACCEPTANCE-RECORD.md](ACCEPTANCE-RECORD.md).
