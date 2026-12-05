# Writer service areas

`app/modules/app_core.js` is the Writer's composition root. Its service owners are grouped into eight labelled sections (`/* ===== Service area: … ===== */`) in their original construction order, and the small base helpers that every area uses live in `app/modules/app_base.js`. Seven areas live in one service-area module each (`*_area.js`). `app_core.js` composes them, and keeps only the eighth section, Core wiring and startup, which is the root's own startup sequence.

## From one root to area modules

Maintainability item 2 measured the owners' lazy dependencies before choosing a layout. Every area reaches into four to seven others, in both directions, and many references point at owners that are constructed later. On the owner's decision of 2026-11-13 the areas first stayed in one root, grouped and measured. On 2026-11-30 the owner reversed that decision and approved the full split by area, delivered in several pull requests of one or two areas each, each through its own Full gate. The seven owner areas moved in four such pull requests.

Core wiring and startup stays in `app_core.js`. It is not a group of service owners. It is the startup sequence itself:

- `WriterState` initialization. This is the only place any Writer module outside the six state boundaries touches `WriterState`: the root assigns each field's initial value at its startup checkpoint, and every later read or write, in the root and in the areas, goes through the boundary that owns the field (`workspaceState`, `editorState`, `startupState`, `catalogState`, `recoveryState`, `importsState`). `audit_scoped_architecture.js` enforces both rules.
- The 58 feature-event registrations, each at its recorded startup checkpoint (`tests/fixtures/feature_event_order.json`).
- The test seams.
- `bootStorage` and the first render.

Its two owners, `A11Y` and `writerStartup`, are constructed at fixed points inside that sequence. Moving the section into a factory would only rename the root and put those checkpoints at risk.

An area module exports one factory, `createXArea(core)`, that constructs the area's owners in their original order and returns the functions `app_core.js` exports. `app_core.js` calls it inside the area's section, at the area's original place in construction order, and re-exports the returned functions under their existing names.

- **Injected dependencies.** `core` holds every dependency the area takes from another area, declared once in `app_core.js` as a `deferredServices` group named after the owning area (`documents`, `storage`, `screens`, `caseWork`, `wiring`, `features`, …). The area module destructures function dependencies at the top of its factory. Each is a deferred forwarder, so the owner is still resolved only when the function is called and construction order is unchanged.
- **Exported bindings stay the seam.** `app_core.js` keeps exporting every function under its existing `export let` name, and suites that evaluate the bundle reassign those bindings to stub a service. So an area also receives its _own_ exported functions through `core` (the group named after the area, for example `records`), and returns each one as `owner.name`. Every lazy reference, same-area or cross-area, therefore still resolves app_core's binding when called, exactly as before the move. Names that suites use by name from the bundle (for example `makePublication`) stay exported from `app_core.js`.
- **Values.** Values owned by another area (for example the feature owners `snow` or `recordIntegrity`) are read through their group (`features.snow`) at their original use checkpoint, never at construction. The scoped-service fixtures canonicalize that same-named member to the identifier it stands for.
- **Imports.** An area module imports shared modules, state boundaries and `app_base.js` directly. It never imports `state.js`. It never imports `app_core.js` or another area module; `audit_service_areas.js` enforces this.
- **Large groups.** A group holds at most 25 fields, like every service interface; an area that takes more from one area receives numbered groups (`caseWork`, `caseWork2`, …).
- **Suites.** Suites find an owner with `writerDeclarations()` from `tests/fixtures/writer_composition.cjs`, which lists the declarations of `app_core.js` with each area factory expanded in place, so ordering checks across areas still hold.

## Areas

Cross-area dependencies count the distinct services one area takes from another (lazy resolvers, getters and forwarders alike); a moved area receives each of them once. A moved area imports `app_base.js` directly, so its base helpers no longer appear as coupling.

| Area                                | Module               | Owners | Examples                                                                                    | Outgoing cross-area dependencies | Incoming |
| ----------------------------------- | -------------------- | ------ | ------------------------------------------------------------------------------------------- | -------------------------------- | -------- |
| Feature owners                      | `features_area.js`   | 12     | `editorScreens`, `snow`, `administration`, `libraryReview`, …                               | 49                               | 49       |
| Screens and shell                   | `screens_area.js`    | 15     | `helperRequests`, `caseSummaryAdapter`, `workspaceShell`, `browserPrinting`, …              | 45                               | 32       |
| Case work                           | `casework_area.js`   | 17     | `folderConnections`, `caseFolderWorkflow`, `localCaseFiles`, `draftSaveControls`, …         | 50                               | 138      |
| Records, publication and correction | `records_area.js`    | 5      | `recordCommit`, `publicationPreparation`, `publicationWorkflow`, `correctionPreparation`, … | 26                               | 17       |
| Storage and recovery                | `storage_area.js`    | 10     | `workspaceDatabase`, `draftPersistence`, `sharedCaseStorage`, `pendingCaseSaves`, …         | 19                               | 45       |
| Documents and history               | `documents_area.js`  | 21     | `recoveryUI`, `catalogForms`, `recordHistory`, `inspectionHistory`, …                       | 51                               | 71       |
| Event owners                        | `events_area.js`     | 16     | `utilityEvents`, `recoveryEvents`, `catalogEvents`, `safetyEvents`, …                       | 142                              | 2        |
| Core wiring and startup             | `app_core.js` (root) | 2      | `A11Y`, `writerStartup`                                                                     | 12                               | 40       |
| base (`app_base.js`)                | —                    | —      | `uid`, `MINDUE`, `FS_OK`, `IDB_OK`, `CASEDIR_EXPECT`, `storageMode`, `COMMITTED`            | 0                                | 0        |

The Core wiring and startup section also holds the listener registrations, test seams and startup that run after every owner exists.

## Rules

- **New owners.** Construct a new owner inside the section for its area (or inside its area module, once moved), after that area's existing owners. Construction order is behavior: listeners register in this order.
- **New dependencies.** Prefer a dependency on an owner in the same area, a shared module, or `app_base.js`. A base helper may import shared modules and state boundaries only. It never calls a service owner.
- **Rules in the root.** A rule that reads only shared modules and state boundaries belongs in a module that owns it, imported by each area that applies it, not in `app_core.js` passed through `wiring`. The correction carry-forward rule (`correction_comparison.js`) is the worked example; [LOCALITY-CORRECTION-COMPARISON-2026-12-05.md](LOCALITY-CORRECTION-COMPARISON-2026-12-05.md) has the receipt and change exercise. Owners keep taking such a rule through their `services`, so owner tests can still substitute it.
- **Coupling ratchet.** `tests/unit/audit_service_areas.js` recomputes the cross-area dependency counts with `tools/service_areas.cjs`.
  - It fails when any area pair grows, when a new pair appears, or when an owner sits outside a section.
  - It also fails when an improvement is not recorded. In that case, lower `tools/service-areas.json` to the measured value (`node tools/service_areas.cjs` prints it).
- **Changing the map.** Adding, renaming or reordering an area needs review: update the section header and the baseline together.
