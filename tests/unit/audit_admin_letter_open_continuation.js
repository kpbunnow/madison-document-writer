/* A slow seasonal-content read cannot replace a later task or win over a newer request. */
const assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom"),
  { compile } = require("../fixtures/equivalence_harness.cjs");

(async () => {
  const {
    initAdministration,
    initNavigation,
    WriterState: s,
  } = await compile('export {initAdministration} from "./administration.js"; export {initNavigation} from "./navigation.js";');
  const letter = (season) => ({ season, sites: [], westPhone: "555-0100", eastPhone: "555-0101" });
  for (const mode of ["ordinary", "screen", "dialog", "same-dialog", "cancel", "reordered", "refused", "stale-refusal"]) {
    const dom = new JSDOM('<div id="overlay"></div>');
    global.document = dom.window.document;
    Object.assign(s, { HELPER: { ok: true }, CASEDIR: { helper: true }, state: { screen: "tools" } });
    const navigation = initNavigation({}),
      requests = [],
      notices = [];
    const services = {
      navigation,
      toast: (message) => notices.push(message),
      helperJSON: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
      A11Y: {
        utility(title, html) {
          document.getElementById("overlay").innerHTML = '<dialog id="utility-dialog"><h2>' + title + "</h2>" + html + "</dialog>";
        },
      },
    };
    try {
      if (mode === "same-dialog") services.A11Y.utility("Earlier task", "<p>Earlier task</p>");
      const owner = initAdministration(services),
        pending = owner.openLetter();
      assert.equal(requests.length, 1);
      if (mode === "screen") s.state.screen = "cases";
      if (mode === "dialog" || mode === "stale-refusal") services.A11Y.utility("Later work", "<textarea>Unsent reminder</textarea>");
      if (mode === "same-dialog") document.getElementById("utility-dialog").innerHTML = "<textarea>Unsent reminder</textarea>";
      if (mode === "cancel") navigation.invalidateUtilities();
      if (mode === "reordered") {
        const newer = owner.openLetter();
        requests[1].resolve({ letter: letter("Newer season") });
        await newer;
      }
      if (mode === "refused" || mode === "stale-refusal") requests[0].reject(new Error("Synthetic unavailable helper"));
      else requests[0].resolve({ letter: letter("Earlier season") });
      await pending;
      const form = document.getElementById("admin-snow-letter-form");
      if (mode === "ordinary" || mode === "reordered") {
        assert.ok(form, mode + ": current review opens");
        assert.equal(form.elements.season.value, mode === "ordinary" ? "Earlier season" : "Newer season");
        assert.equal(typeof form.onsubmit, "function");
      } else assert.equal(form, null, mode + ": stale/failed read cannot open a review");
      if (["dialog", "same-dialog", "stale-refusal"].includes(mode)) assert.equal(document.querySelector("textarea").value, "Unsent reminder");
      assert.deepEqual(notices, mode === "refused" ? ["Synthetic unavailable helper"] : [], "only a current refusal is announced");
    } finally {
      dom.window.close();
      delete global.document;
    }
  }
  console.log("PASS seasonal review opening: current, navigated, replaced, cancelled, reordered and failed reads");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
