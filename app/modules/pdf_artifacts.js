import { startupState as startup } from "./startup_state.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
/* Retained PDF outbox and location verification; helper adapters retain file authority. */
import { deliveredByCitation } from "./document_rules.js";
import { effectiveFiled } from "./writer_queries.js";
import { esc as dep_esc } from "./presentation_format.js";
import { authFetch } from "./helper_transport.js";
import { html, raw } from "./screen_html.js";
import { ownValue, assignOwnData } from "./record_values.js";

function closeUnusedViewers(viewers) {
  for (const viewer of viewers)
    try {
      viewer?.close();
    } catch {
      /* A browser refusal must not prevent cleanup of the other unused viewers. */
    }
}

function openOutboxViewers(count) {
  const viewers = [];
  try {
    for (let n = 0; n < count; n++) viewers.push(window.open("about:blank", "_blank"));
    return viewers;
  } catch (error) {
    closeUnusedViewers(viewers);
    throw error;
  }
}

/* Capture one display read before testing ownership, preserving operation-local read accounting. */
function artifactDisplayEntry(entries, id) {
  const value = entries?.[id];
  return entries && Object.hasOwn(entries, id) ? value : undefined;
}

export function pdfTransferState(d) {
  if (deliveredByCitation(d)) return "included in citation PDF";
  if (!effectiveFiled(d)) return "unfiled";
  if (!d.filedArtifact) return "historical / location unverified";
  if (
    artifactDisplayEntry(workspace.ARTIFACT_IDENTITY, d.id) &&
    artifactDisplayEntry(workspace.ARTIFACT_IDENTITY, d.id) !== d.filedArtifact.filename + "|" + d.filedArtifact.sha256
  )
    return "location unverified";
  if (artifactDisplayEntry(workspace.ARTIFACT_VERIFY, d.id) === "invalid") return "invalid artifact identity";
  if (
    artifactDisplayEntry(workspace.ARTIFACT_VERIFY, d.id) === "unavailable" ||
    artifactDisplayEntry(workspace.ARTIFACT_VERIFY, d.id) === "incomplete"
  )
    return artifactDisplayEntry(workspace.ARTIFACT_LOCATIONS, d.id)
      ? "last verified location; refresh unavailable"
      : "location verification unavailable";
  const places = artifactDisplayEntry(workspace.ARTIFACT_LOCATIONS, d.id);
  if (!places) return "location unverified";
  if (places.some((x) => x.includes("conflict"))) return "artifact conflict";
  if (places.includes("shared")) return "shared";
  if (places.includes("local")) return "local outbox";
  return "missing or unavailable";
}

export function independentArtifact(d) {
  return !d.draft && !d.void && !d.superseded && !deliveredByCitation(d);
}

function selectedOutbox() {
  const form = document.getElementById("outbox-form");
  return [...form.querySelectorAll("[name=pdf]:checked")]
    .map((el) => workspace.OUTBOX_FILES[Number(el.value)])
    .filter(Boolean)
    .map(({ name, sha256 }) => ({ name, sha256 }));
}

/* Inert construction: dependencies and browser/state objects are read only by operations. */
// The outbox dialog: each local PDF awaiting shared filing, with transfer and print.
function outboxHTML() {
  return html`<p>Select existing PDFs to file or open for printing. Conflicting shared copies stay in the outbox for review. Transferring or printing does not confirm mailing, email delivery or Accela recording.</p><button class="btn" data-sync-safety>Back to saved work &amp; connection</button><form id="outbox-form"><table><caption>Local PDFs awaiting shared filing</caption><thead><tr><th scope="col">Select</th><th scope="col">PDF</th><th scope="col">Bytes</th></tr></thead><tbody>${raw(
    "".concat(
      workspace.OUTBOX_FILES.map(
        (file, n) =>
          '<tr><td><input type="checkbox" name="pdf" value="' +
          `${n}` +
          '" aria-label="Select ' +
          `${dep_esc(file.name)}` +
          '"></td><th scope="row">' +
          `${dep_esc(file.name)}` +
          "</th><td>" +
          `${file.size}` +
          "</td></tr>",
      ).join("") || '<tr><td colspan="3">No local outbox PDFs.</td></tr>',
    ),
  )}</tbody></table><button class="btn" type="submit">Transfer selected PDFs</button> <button class="btn" type="button" data-outbox-print>Print selected PDFs</button></form>`;
}

// One batch of filed-PDF location checks; a batch the helper refuses as malformed is split in half and retried.
/* The helper's row names this document, lists string locations, and agrees with its checksum when it reports one. */
const artifactRowMatches = (row, source) =>
  !!source &&
  Array.isArray(row.locations) &&
  row.locations.every((place) => typeof place === "string") &&
  !(row.sha256 && row.sha256 !== source.sha256);

async function checkArtifactGroup(services, group, next, status) {
  try {
    const result = await services.helperJSON("/artifact/status", { items: group });
    const wanted = new Map(group.map((x) => [x.docId, x]));
    for (const row of result.items || []) {
      const source = wanted.get(row.docId);
      if (!artifactRowMatches(row, source)) continue;
      assignOwnData(next, { [row.docId]: row.locations });
      assignOwnData(status, { [row.docId]: "verified" });
    }
    for (const x of group) if (!ownValue(status, x.docId)) assignOwnData(status, { [x.docId]: "incomplete" });
  } catch (e) {
    await artifactGroupFailed(services, group, next, status, e);
  }
}

/* A refused batch is halved until each document is checked alone; a lone refused document is invalid, anything else unavailable. */
async function artifactGroupFailed(services, group, next, status, e) {
  if (group.length > 1 && /invalid|limit|checksum|filename|item/i.test(e.message || "")) {
    const middle = Math.floor(group.length / 2);
    await checkArtifactGroup(services, group.slice(0, middle), next, status);
    await checkArtifactGroup(services, group.slice(middle), next, status);
  } else
    for (const x of group)
      assignOwnData(status, { [x.docId]: group.length === 1 && /invalid|checksum|filename/i.test(e.message || "") ? "invalid" : "unavailable" });
}

// Hand one outbox PDF to its opened viewer, printing once it loads, or download it when no viewer opened.
function showOutboxPdf(services, viewer, url, item) {
  if (viewer) {
    viewer.addEventListener(
      "load",
      () => {
        setTimeout(() => {
          try {
            if (!viewer.closed) {
              viewer.focus();
              viewer.print();
            }
          } catch {
            services.toast("Use the opened PDF viewer’s Print control.", { severity: "warning" });
          }
        }, 1200);
      },
      { once: true },
    );
    viewer.location.href = url;
  } else {
    const link = document.createElement("a");
    link.href = url;
    link.download = item.name;
    link.click();
  }
}

// A document whose filed PDF changed while its location was checked keeps no location from that check.
function dropChangedArtifacts(items, ids, next, status) {
  for (const x of items) {
    const current = workspace.DOCS.find((d) => d.id === x.docId)?.filedArtifact;
    if (!current || current.filename + "|" + current.sha256 !== ownValue(ids, x.docId)) {
      delete next[x.docId];
      assignOwnData(status, { [x.docId]: "incomplete" });
      delete workspace.ARTIFACT_IDENTITY[x.docId];
    }
  }
}

export function createPdfArtifacts(services) {
  async function showOutbox() {
    const context = services.navigation.utilityContext(),
      result = await services.helperJSON("/outbox/list");
    if (!services.navigation.utilityCurrent(context)) return false;
    workspace.OUTBOX_FILES = result.files;
    if (startup.HELPER) startup.HELPER.outbox = result.files.length;
    services.A11Y.utility("PDF outbox", outboxHTML());
  }

  async function printOutbox() {
    const items = selectedOutbox();
    if (!items.length || items.length > 20) throw new Error("Select 1–20 PDFs to print");
    const viewers = openOutboxViewers(items.length);
    for (let n = 0; n < items.length; n++) {
      const item = items[n];
      let url;
      try {
        const response = await authFetch("/outbox/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        if (!response.ok) throw new Error((await response.json()).error || "Could not read PDF");
        const blob = await response.blob(),
          viewer = viewers[n];
        url = URL.createObjectURL(blob);
        showOutboxPdf(services, viewer, url, item);
        const retainedUrl = url;
        setTimeout(() => URL.revokeObjectURL(retainedUrl), 120000);
      } catch (error) {
        if (url) URL.revokeObjectURL(url);
        // Earlier PDFs were handed to the user; only the failed/unprocessed viewers are unused.
        closeUnusedViewers(viewers.slice(n));
        throw error;
      }
    }
    services.toast("Opened selected PDF copies. Use each PDF viewer’s Print control.", { severity: "success" });
  }

  async function refreshArtifactLocations() {
    const token = ++workspace.ARTIFACT_SEQ;
    const items = workspace.DOCS.filter((d) => !d.draft && d.filedArtifact?.filename && d.filedArtifact?.sha256).map((d) => ({
      filename: d.filedArtifact.filename,
      sha256: d.filedArtifact.sha256,
      docId: d.id,
    }));
    const ids = Object.fromEntries(items.map((x) => [x.docId, x.filename + "|" + x.sha256]));
    for (const id of Object.keys(workspace.ARTIFACT_LOCATIONS))
      if (ownValue(ids, id) !== ownValue(workspace.ARTIFACT_IDENTITY, id)) delete workspace.ARTIFACT_LOCATIONS[id];
    workspace.ARTIFACT_IDENTITY = ids;
    if (!startup.HELPER) {
      for (const x of items) assignOwnData(workspace.ARTIFACT_VERIFY, { [x.docId]: "unavailable" });
      if (editor.state.screen === "cases") services.render();
      return;
    }

    const batches = [];
    for (let i = 0; i < items.length; i += 100) batches.push(items.slice(i, i + 100));
    const next = { ...workspace.ARTIFACT_LOCATIONS },
      status = {};
    for (const id of Object.keys(next)) if (!ownValue(ids, id)) delete next[id];
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, batches.length) }, async () => {
        while (cursor < batches.length) {
          const batch = batches[cursor++];
          await checkArtifactGroup(services, batch, next, status);
        }
      }),
    );
    if (token !== workspace.ARTIFACT_SEQ) return;
    dropChangedArtifacts(items, ids, next, status);
    workspace.ARTIFACT_LOCATIONS = next;
    workspace.ARTIFACT_VERIFY = status;
    if (editor.state.screen === "cases") services.render();
  }

  return { showOutbox, selectedOutbox, printOutbox, refreshArtifactLocations };
}
