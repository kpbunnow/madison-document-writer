/* Exercise real lock-assistant owners and forms across delayed helper responses. */
const assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom"),
  { compile, listenerTarget } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile(
    'export {createSafetyEvents} from "./safety_events.js";export {createLanguageCatalog} from "./language_catalog.js";export {initNavigation} from "./navigation.js";',
  );
  let checks = 0;
  function setup() {
    const dom = new JSDOM("<body></body>"),
      s = api.WriterState,
      messages = [],
      requests = [];
    global.document = dom.window.document;
    global.FormData = dom.window.FormData;
    Object.assign(s, {
      state: { screen: "tools", modal: null },
      SAFETY_LOCK: { number: "QA-A", resource: "case", token: "old-token", present: true, at: 1, ageSeconds: 1 },
    });
    const utility = (title, body) => {
      document.getElementById("utility-dialog")?.remove();
      const dialog = document.createElement("dialog");
      dialog.id = "utility-dialog";
      dialog.open = true;
      dialog.innerHTML = body;
      document.body.append(dialog);
      return dialog;
    };
    const services = {
      navigation: api.initNavigation({}),
      A11Y: { utility },
      toast: (text, options) => messages.push({ text, options }),
      helperJSON: (url, body) => new Promise((resolve, reject) => requests.push({ url, body, resolve, reject })),
    };
    const catalog = api.createLanguageCatalog(services);
    services.showLock = catalog.showLock;
    const target = listenerTarget();
    api.createSafetyEvents(services).registerLockRelease(target);
    return { dom, s, messages, requests, utility, catalog, target };
  }
  for (const mode of ["new lock", "normal", "new token", "closed", "other dialog", "navigation", "new state", "refused", "stale refusal"]) {
    const f = setup();
    try {
      f.catalog.showLock();
      const form = document.getElementById("lock-release-form"),
        button = form.querySelector("button"),
        original = f.s.SAFETY_LOCK;
      form.elements.administrator.value = "Synthetic administrator";
      form.elements.reason.value = "Synthetic helper verified stopped";
      form.elements.confirmed.checked = true;
      const pending = f.target.listeners.submit({ target: form, preventDefault() {} });
      assert.equal(button.disabled, true);
      assert.equal(f.requests.length, 1);
      assert.equal(f.requests[0].url, "/locks/release");
      assert.deepEqual(
        f.requests[0].body,
        {
          number: "QA-A",
          resource: "case",
          token: "old-token",
          administrator: "Synthetic administrator",
          reason: "Synthetic helper verified stopped",
          confirmed: true,
        },
        "authority evidence belongs to the original request",
      );
      if (mode === "new lock" || mode === "stale refusal") {
        f.s.SAFETY_LOCK = { ...original, number: "QA-B", token: "new-token" };
        f.catalog.showLock();
      } else if (mode === "new token") {
        original.token = "new-token";
        f.catalog.showLock();
      } else if (mode === "closed") document.getElementById("utility-dialog").open = false;
      else if (mode === "other dialog") f.utility("Other work", "<textarea>Later unsaved note</textarea>");
      else if (mode === "navigation") f.s.state.screen = "write";
      else if (mode === "new state") f.s.state = { ...f.s.state };
      const dialog = document.getElementById("utility-dialog"),
        before = dialog.innerHTML;
      if (mode.includes("refus")) f.requests[0].reject(new Error("Owning helper is still active"));
      else f.requests[0].resolve({ ok: true });
      await pending;
      if (["new lock", "new token", "stale refusal"].includes(mode)) assert.equal(f.s.SAFETY_LOCK.present, true, mode);
      else if (mode !== "refused") assert.equal(original.present, false, mode);
      if (mode === "normal") {
        assert.match(document.getElementById("utility-dialog").textContent, /No lock is present/);
        assert.equal(f.messages.at(-1).options.severity, "success");
      } else {
        assert.equal(document.getElementById("utility-dialog"), dialog, mode + ": no replacement dialog");
        if (mode !== "refused") assert.equal(dialog.innerHTML, before, mode + ": retain later contents");
        else assert.equal(form.elements.reason.value, "Synthetic helper verified stopped");
      }
      if (mode === "closed") assert.equal(dialog.open, false);
      if (mode.includes("refus")) {
        assert.equal(original.present, true);
        assert.equal(button.disabled, false);
        assert.match(f.messages.at(-1).text, /Owning helper is still active/);
      } else assert.match(f.messages.at(-1).text, /QA-A/, "completion identifies the released case");
      checks++;
    } finally {
      f.dom.window.close();
    }
  }
  for (const mode of ["normal", "no dialog", "navigation", "closed", "other dialog", "reordered", "cancelled newer", "refused", "stale refusal"]) {
    const f = setup();
    try {
      if (mode !== "no dialog") f.utility("Original", "<p>Original safety checks</p>");
      global.prompt = () => "QA-A";
      const pending = f.catalog.inspectLock();
      assert.equal(f.requests[0].url, "/locks/status?number=QA-A");
      if (mode === "navigation" || mode === "stale refusal") f.s.state.screen = "write";
      else if (mode === "closed") document.getElementById("utility-dialog").open = false;
      else if (mode === "other dialog") f.utility("New work", "<textarea>Later unsaved note</textarea>");
      else if (mode === "reordered") {
        global.prompt = () => "QA-B";
        const newer = f.catalog.inspectLock();
        f.requests[1].resolve({ token: "new-token", present: false });
        await newer;
        assert.equal(f.s.SAFETY_LOCK.number, "QA-B");
      } else if (mode === "cancelled newer") {
        global.prompt = () => null;
        await f.catalog.inspectLock();
        assert.equal(f.requests.length, 1);
      }
      const expectedLock = f.s.SAFETY_LOCK,
        dialog = document.getElementById("utility-dialog"),
        before = dialog?.innerHTML;
      if (mode.includes("refus")) f.requests[0].reject(new Error("Status unavailable"));
      else f.requests[0].resolve({ token: "read-token", present: false });
      await pending;
      if (mode === "normal" || mode === "no dialog") {
        assert.equal(f.s.SAFETY_LOCK.number, "QA-A");
        assert.equal(f.s.SAFETY_LOCK.token, "read-token");
        assert.match(document.getElementById("utility-dialog").textContent, /No lock is present/);
      } else {
        assert.equal(f.s.SAFETY_LOCK, expectedLock);
        if (mode === "reordered") assert.equal(f.s.SAFETY_LOCK.number, "QA-B");
        assert.equal(document.getElementById("utility-dialog"), dialog, mode + ": retain current dialog");
        assert.equal(dialog.innerHTML, before);
      }
      if (mode === "closed") assert.equal(dialog.open, false);
      assert.equal(f.messages.length, mode === "refused" ? 1 : 0, "only a current refusal is displayed");
      checks++;
    } finally {
      f.dom.window.close();
    }
  }
  console.log("PASS " + checks + " actual lock-assistant continuations: identity, form evidence, navigation, dialogs, ordering and refusals");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
