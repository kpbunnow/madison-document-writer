/* The browser's own case-file check (caseFileFault) for helper tests: node tests/fixtures/case_file_fault.cjs <files.json>
   prints one fault string per file ("" when the browser would open it). Bundled from app/modules without startup. */
const path = require("node:path"),
  fs = require("node:fs"),
  esbuild = require("esbuild");
const ROOT = path.resolve(__dirname, "../..");
(async () => {
  const built = await esbuild.build({
    stdin: { contents: "export {caseFileFault} from './case_file_rules.js';", resolveDir: path.join(ROOT, "app/modules") },
    bundle: true,
    write: false,
    format: "cjs",
    plugins: [
      {
        name: "data",
        setup(build) {
          build.onResolve({ filter: /\/data\// }, (args) => ({ path: path.join(ROOT, "build/generated/modules/data", path.basename(args.path)) }));
        },
      },
    ],
  });
  const box = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(box, box.exports);
  const files = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(files.map((file) => box.exports.caseFileFault(file))));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
