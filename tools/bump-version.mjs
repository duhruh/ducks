#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = process.env.BUILD_WORKSPACE_DIRECTORY || path.resolve(__dirname, "..");

const uiPackagePath = path.join(repoRoot, "ui", "package.json");
const moduleBazelPath = path.join(repoRoot, "MODULE.bazel");
const duckJucePath = path.join(repoRoot, "audio", "ducks", "duck_juce.cc");

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Invalid semver version: "${version}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function nextVersion(current, target) {
  if (/^\d+\.\d+\.\d+$/.test(target)) {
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
        `Usage: bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z> (got "${target}")`
      );
  }
}

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z>");
  process.exit(1);
}

const uiPkg = JSON.parse(fs.readFileSync(uiPackagePath, "utf8"));
const oldVersion = uiPkg.version;
const newVersion = nextVersion(oldVersion, arg);

// 1. ui/package.json
uiPkg.version = newVersion;
fs.writeFileSync(uiPackagePath, `${JSON.stringify(uiPkg, null, 2)}\n`, "utf8");

// 2. MODULE.bazel
const moduleBazel = fs.readFileSync(moduleBazelPath, "utf8");
const updatedModule = moduleBazel.replace(
  /(module\(\s*name\s*=\s*"ducks",\s*version\s*=\s*")[^"]+(")/,
  `$1${newVersion}$2`
);
if (updatedModule === moduleBazel) {
  throw new Error("Could not find module version in MODULE.bazel");
}
fs.writeFileSync(moduleBazelPath, updatedModule, "utf8");

// 3. audio/ducks/duck_juce.cc
const duckJuce = fs.readFileSync(duckJucePath, "utf8");
const updatedDuckJuce = duckJuce.replace(
  /(DuckJuce::getApplicationVersion\(\)\s*\{\s*return\s*")[^"]+(";)/,
  `$1${newVersion}$2`
);
if (updatedDuckJuce === duckJuce) {
  throw new Error("Could not find DuckJuce::getApplicationVersion() in audio/ducks/duck_juce.cc");
}
fs.writeFileSync(duckJucePath, updatedDuckJuce, "utf8");

console.log(`Bumped Ducks version: ${oldVersion} -> ${newVersion}`);
console.log("Updated files:");
console.log("  - ui/package.json");
console.log("  - MODULE.bazel");
console.log("  - audio/ducks/duck_juce.cc");
