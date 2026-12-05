// Report hand-off to the Writer: the channel, open-in-Writer and the return.
import { ReportsState } from "./state.js";
import { validSort } from "./report_presentation.js";

// A Writer reply about the case request this Reports tab is waiting for.
export const handoffMessage = (e, kind) => e.data?.kind === kind && e.data.request === ReportsState.S.handoff?.request;

export function reportHandoffAccepted(services) {
  ReportsState.S.handoff.accepted = true;
  ReportsState.S.reportNotice = "Existing Writer tab received the case request…";
  services.render();
}

export function reportHandoffResult(services, data) {
  ReportsState.S.reportNotice = data.ok
    ? "Case " + ReportsState.S.handoff.number + " opened in the existing Writer tab. Switch to that tab."
    : "Writer could not open the case: " + data.error;
  ReportsState.S.handoff = null;
  services.render();
}

// Restore the context saved by Open case in Writer before acknowledging; without one the current view stays.
export function reportReturnFromWriter(services, data) {
  const restored = services.restoreReportReturn();
  ReportsState.REPORT_LINK.postMessage({ kind: "return-ack", request: data.request });
  window.focus();
  ReportsState.S.reportNotice = restored ? "Returned from Writer to the saved report context." : "Returned from Writer.";
  services.render();
}

export function scopedReportsChannel(services) {
  if (!("BroadcastChannel" in window)) return null;
  if (!ReportsState.REPORT_LINK) {
    ReportsState.REPORT_LINK = new BroadcastChannel(services.REPORT_CHANNEL);
    ReportsState.REPORT_LINK.onmessage = (e) => {
      if (handoffMessage(e, "accepted")) reportHandoffAccepted(services);
      if (handoffMessage(e, "result")) reportHandoffResult(services, e.data);
      if (e.data?.kind === "return") reportReturnFromWriter(services, e.data);
    };
  }
  return ReportsState.REPORT_LINK;
}

export function scopedOpenInWriter(services, number) {
  if (!ReportsState.S.M?.byNo[number]) return;
  const request = String(Date.now()) + "-" + Math.random().toString(36).slice(2);
  ReportsState.S.handoff = { request, number };
  try {
    localStorage.setItem(
      "madison-report-return-v1",
      JSON.stringify({
        report: ReportsState.S.screen,
        filters: ReportsState.S.F,
        view: ReportsState.S.view,
        dateMode: ReportsState.S.dateMode,
        sort: validSort(ReportsState.S.tableSort, ReportsState.S.screen),
      }),
    );
  } catch {
    /* Return preferences are optional; the explicit handoff still opens and verifies the shared case. */
  }
  ReportsState.S.reportNotice = "Contacting the Writer for " + number + "…";
  services.render();
  const summary = ReportsState.S.raw?.summaries?.find((x) => x.case?.number === number);
  scopedReportsChannel(services)?.postMessage({ kind: "open", request, number, eventCount: summary?.eventCount });
  setTimeout(() => {
    if (ReportsState.S.handoff?.request !== request || ReportsState.S.handoff.accepted) return;
    const tab = window.open("madison-document-writer.html?case=" + encodeURIComponent(number), "_blank");
    ReportsState.S.reportNotice = tab
      ? "Writer opened in a new tab. It will resolve the shared case."
      : "Writer was blocked. Open Document Writer, then choose this case from the shared record.";
    ReportsState.S.handoff = null;
    services.render();
  }, 1100);
  setTimeout(() => {
    if (ReportsState.S.handoff?.request !== request) return;
    ReportsState.S.reportNotice = "Writer did not finish opening this case. Switch to the Writer tab and check its message, or retry the handoff.";
    ReportsState.S.handoff = null;
    services.render();
  }, 15000);
}
