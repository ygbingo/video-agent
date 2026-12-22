// Use the project's existing TypeScript installation without writing build files.
// Each node:test suite gets its own process. Unexpected provider calls must fail.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

global.fetch = async () => { throw new Error("Test network access is disabled"); };
for (const ext of [".ts", ".tsx"]) {
  require.extensions[ext] = (mod, filename) => {
    const load = mod.require.bind(mod);
    mod.require = (name) => load(name.startsWith("@/")
      ? path.join(__dirname, "../src", name.slice(2)) : name);
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: filename,
    });
    mod._compile(outputText, filename);
  };
}
