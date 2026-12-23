import { createRequire } from "module";

// On Windows under Bazel + aspect_rules_js, JS_BINARY__PATCH_NODE_FS returns
// lowercase realpaths (C:\users\david\_bazel_david\...) while Vite/Vitest use
// original OS casing (C:\Users\David\_bazel_David\...). Because Node's
// require.cache is case-sensitive, React can be loaded twice in the same test
// process (causing "Invalid hook call"). Aliasing the Module object in
// Mod._cache across casing variants ensures both CJS require() and Node's
// ESM-to-CJS translator share the exact same React instance.
if (process.platform === "win32") {
  const req = createRequire(import.meta.url);
  const Mod = req("module");
  const origLoad = Mod._load;
  const moduleByLower = new Map();

  const isReactPath = (p) => {
    const norm = p.toLowerCase().replace(/\//g, "\\");
    return (
      norm.includes(".aspect_rules_js\\react@") &&
      (norm.endsWith("\\react\\index.js") ||
        norm.endsWith("\\react\\cjs\\react.development.js") ||
        norm.endsWith("\\react\\cjs\\react.production.min.js"))
    );
  };

  for (const key of Object.keys(Mod._cache)) {
    if (isReactPath(key)) {
      moduleByLower.set(key.toLowerCase().replace(/\//g, "\\"), Mod._cache[key]);
    }
  }

  Mod._load = function (request, parent, isMain) {
    if (request === "react" || request.startsWith("react/") || isReactPath(request)) {
      const resolved = Mod._resolveFilename(request, parent, isMain);
      if (typeof resolved === "string" && isReactPath(resolved)) {
        const key = resolved.toLowerCase().replace(/\//g, "\\");
        const existing = moduleByLower.get(key);
        if (existing) {
          Mod._cache[resolved] = existing;
          return existing.exports;
        }
        const loaded = origLoad.apply(this, arguments);
        if (Mod._cache[resolved]) {
          moduleByLower.set(key, Mod._cache[resolved]);
        }
        return loaded;
      }
    }
    return origLoad.apply(this, arguments);
  };
}
