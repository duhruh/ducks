#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveRepoRoot() {
  if (process.env.BUILD_WORKSPACE_DIRECTORY) {
    return process.env.BUILD_WORKSPACE_DIRECTORY;
  }
  if (process.env.TEST_SRCDIR && fs.existsSync(path.join(process.cwd(), "ui", "package.json"))) {
    return process.cwd();
  }
  return path.resolve(__dirname, "..");
}

const repoRoot = resolveRepoRoot();

const uiPackagePath = path.join(repoRoot, "ui", "package.json");
const moduleBazelPath = path.join(repoRoot, "MODULE.bazel");
const duckJucePath = path.join(repoRoot, "audio", "ducks", "duck_juce.cc");
const docsIndexPath = path.join(repoRoot, "docs", "index.html");
const docsGuidePath = path.join(repoRoot, "docs", "docs.html");
const docsVersionJsPath = path.join(repoRoot, "docs", "version.js");

const htmlTargets = [
  { label: "docs/index.html", filePath: docsIndexPath },
  { label: "docs/docs.html", filePath: docsGuidePath },
];

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const MODULE_BAZEL_RE = /(module\(\s*name\s*=\s*"ducks",\s*version\s*=\s*")([^"]+)(")/;
const DUCK_JUCE_RE = /(DuckJuce::getApplicationVersion\(\)\s*\{\s*return\s*")([^"]+)(";)/;
const DATA_VERSION_RE = /(<span\b[^>]*\bdata-ducks-version\b[^>]*>)(v\d+\.\d+\.\d+)(<\/span>)/g;
const META_VERSION_RE = /(<meta\b[^>]*\bcontent="[^"]*\bDucks )(v\d+\.\d+\.\d+)([^"]*")/g;
const VERSION_SCRIPT_RE = /<script\b[^>]*\bsrc="version\.js"[^>]*><\/script>/;
const ANY_V_SEMVER_RE = /\bv(\d+\.\d+\.\d+)\b/g;

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Invalid semver version: "${version}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function nextVersion(current, target) {
  if (SEMVER_RE.test(target)) {
    return target;
  }
  const [major, minor, patch] = parseSemver(current);
  switch (target) {
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "major":
      return `${major + 1}.0.0`;
    default:
      throw new Error(
        `Usage: bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z> | --check [--expect <X.Y.Z>] (got "${target}")`
      );
  }
}

function runCheck(expectArg) {
  const errors = [];
  const uiPkg = JSON.parse(fs.readFileSync(uiPackagePath, "utf8"));
  const version = uiPkg.version;
  try {
    parseSemver(version);
  } catch (err) {
    errors.push(`ui/package.json: ${err.message}`);
  }

  const expectedTag = `v${version}`;

  if (expectArg !== undefined) {
    const normalizedExpect = expectArg.startsWith("v") ? expectArg.slice(1) : expectArg;
    try {
      parseSemver(normalizedExpect);
      if (version !== normalizedExpect) {
        errors.push(`ui/package.json version "${version}" does not match expected "${normalizedExpect}"`);
      }
    } catch (err) {
      errors.push(`--expect: ${err.message}`);
    }
  }

  const moduleBazel = fs.readFileSync(moduleBazelPath, "utf8");
  const moduleMatch = MODULE_BAZEL_RE.exec(moduleBazel);
  if (!moduleMatch) {
    errors.push("MODULE.bazel: could not find module version");
  } else if (moduleMatch[2] !== version) {
    errors.push(`MODULE.bazel version "${moduleMatch[2]}" does not match ui/package.json "${version}"`);
  }

  const duckJuce = fs.readFileSync(duckJucePath, "utf8");
  const duckMatch = DUCK_JUCE_RE.exec(duckJuce);
  if (!duckMatch) {
    errors.push("audio/ducks/duck_juce.cc: could not find DuckJuce::getApplicationVersion()");
  } else if (duckMatch[2] !== version) {
    errors.push(`audio/ducks/duck_juce.cc version "${duckMatch[2]}" does not match ui/package.json "${version}"`);
  }

  if (!fs.existsSync(docsVersionJsPath)) {
    errors.push("docs/version.js is missing");
  }

  for (const { label, filePath } of htmlTargets) {
    const html = fs.readFileSync(filePath, "utf8");

    if (!VERSION_SCRIPT_RE.test(html)) {
      errors.push(`${label}: missing <script src="version.js" ...></script>`);
    }

    const dataMatches = [...html.matchAll(DATA_VERSION_RE)];
    if (dataMatches.length === 0) {
      errors.push(`${label}: no <span data-ducks-version>vX.Y.Z</span> elements found`);
    } else {
      for (const m of dataMatches) {
        if (m[2] !== expectedTag) {
          errors.push(`${label}: data-ducks-version "${m[2]}" does not match expected "${expectedTag}"`);
        }
      }
    }

    const metaMatches = [...html.matchAll(META_VERSION_RE)];
    if (metaMatches.length === 0) {
      errors.push(`${label}: no <meta content="...Ducks vX.Y.Z..."> tags found`);
    } else {
      for (const m of metaMatches) {
        if (m[2] !== expectedTag) {
          errors.push(`${label}: meta version "${m[2]}" does not match expected "${expectedTag}"`);
        }
      }
    }

    for (const m of html.matchAll(ANY_V_SEMVER_RE)) {
      const found = `v${m[1]}`;
      if (found !== expectedTag) {
        errors.push(`${label}: found stale version "${found}" (expected "${expectedTag}")`);
      }
    }
  }

  if (errors.length > 0) {
    console.error("Version sync check failed:");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(`Version sync OK: ${expectedTag}`);
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z> | --check [--expect <X.Y.Z>]");
  process.exit(1);
}

if (args[0] === "--check") {
  let expectArg;
  if (args[1] === "--expect") {
    if (!args[2]) {
      console.error("Missing value for --expect");
      process.exit(1);
    }
    expectArg = args[2];
  } else if (args.length > 1) {
    console.error(`Unknown argument(s) for --check: ${args.slice(1).join(" ")}`);
    process.exit(1);
  }
  runCheck(expectArg);
  process.exit(0);
}

const uiPkg = JSON.parse(fs.readFileSync(uiPackagePath, "utf8"));
const oldVersion = uiPkg.version;
const newVersion = nextVersion(oldVersion, args[0]);
const newTag = `v${newVersion}`;

// 1. ui/package.json
uiPkg.version = newVersion;
fs.writeFileSync(uiPackagePath, `${JSON.stringify(uiPkg, null, 2)}\n`, "utf8");

// 2. MODULE.bazel
const moduleBazel = fs.readFileSync(moduleBazelPath, "utf8");
const updatedModule = moduleBazel.replace(MODULE_BAZEL_RE, `$1${newVersion}$3`);
if (!MODULE_BAZEL_RE.test(moduleBazel)) {
  throw new Error("Could not find module version in MODULE.bazel");
}
fs.writeFileSync(moduleBazelPath, updatedModule, "utf8");

// 3. audio/ducks/duck_juce.cc
const duckJuce = fs.readFileSync(duckJucePath, "utf8");
const updatedDuckJuce = duckJuce.replace(DUCK_JUCE_RE, `$1${newVersion}$3`);
if (!DUCK_JUCE_RE.test(duckJuce)) {
  throw new Error("Could not find DuckJuce::getApplicationVersion() in audio/ducks/duck_juce.cc");
}
fs.writeFileSync(duckJucePath, updatedDuckJuce, "utf8");

// 4 & 5. docs/index.html & docs/docs.html
for (const { label, filePath } of htmlTargets) {
  const html = fs.readFileSync(filePath, "utf8");
  let dataCount = 0;
  let metaCount = 0;
  let updatedHtml = html.replace(DATA_VERSION_RE, (_, open, _oldVer, close) => {
    dataCount += 1;
    return `${open}${newTag}${close}`;
  });
  if (dataCount === 0) {
    throw new Error(`Could not find any data-ducks-version spans in ${label}`);
  }
  updatedHtml = updatedHtml.replace(META_VERSION_RE, (_, prefix, _oldVer, suffix) => {
    metaCount += 1;
    return `${prefix}${newTag}${suffix}`;
  });
  if (metaCount === 0) {
    throw new Error(`Could not find any Ducks version meta tags in ${label}`);
  }
  fs.writeFileSync(filePath, updatedHtml, "utf8");
}

console.log(`Bumped Ducks version: ${oldVersion} -> ${newVersion}`);
console.log("Updated files:");
console.log("  - ui/package.json");
console.log("  - MODULE.bazel");
console.log("  - audio/ducks/duck_juce.cc");
console.log("  - docs/index.html");
console.log("  - docs/docs.html");
