# Release Process

This document is the single source of truth for cutting, verifying, and publishing a new **Ducks** desktop release. Humans and AI agents—whether using **Jujutsu (`jj`)** or **Git (`git`)**—should follow these steps in order.

---

## Prerequisites

- **Bazelisk** (reads `.bazelversion`, pinned to Bazel `8.9.0`)
- **Windows C++ toolchain**: Visual Studio 2022 or Visual Studio 2026 with **Desktop development with C++** and Windows 10/11 SDK
- **Git for Windows** (`bash.exe` for `aspect_rules_js`)
- **Bazelisk** (fetches Node, Go, Python, and Terraform automatically)
- **GitHub CLI (`gh`)** installed and authenticated with push/release access to `duhruh/ducks`

### Windows Bazel Environment Variables

If Bazel does not auto-detect Visual Studio or Git Bash, set these in PowerShell before running `bazel`:

```powershell
$env:BAZEL_SH = "C:\Program Files\Git\bin\bash.exe"
$env:BAZEL_VS = "C:\Program Files\Microsoft Visual Studio\18\Community"
$env:BAZEL_VC = "C:\Program Files\Microsoft Visual Studio\18\Community\VC"
```

### Detecting the Active VCS

- If a `.jj/` directory exists at the workspace root (or an ancestor), use **`jj`** commands below.
- Otherwise, use **`git`** commands below.

> **Non-colocated `jj` note:** Every `gh` command passes `-R duhruh/ducks` so it works identically in non-colocated `jj` workspaces without a `.git/` directory at the repo root.

---

## Custom Tooling in This Repository

- **`bazel run //tools:bump_version -- <patch|minor|major|X.Y.Z>`**
  Atomically updates the Ducks version across:
  - `ui/package.json`
  - `MODULE.bazel`
  - `audio/ducks/duck_juce.cc`
  - `docs/index.html`
  - `docs/docs.html`
  The marketing and documentation pages load `docs/version.js` to keep displayed versions dynamically synced to the latest GitHub Release at runtime, while `docs/index.html` uses stable `/releases/latest/download/Ducks-win-Setup.exe` links and **Velopack** generates `releases.win.json` directly on each GitHub Release.
  Version consistency across all 5 files is enforced by `bazel test //tools:version_sync_test` and the CI `Verify Version Sync` job (`node tools/bump-version.mjs --check`).
- **`.github/workflows/release.yml`**
  GitHub Actions workflow triggered on `main` pushes, `pull_request` to `main`, `v*` release tags, and manual `workflow_dispatch`:
  - Docs/Markdown-only changes skip Bazel builds while keeping `CI Gate` green.
  - `backend` and `ui-checks` run on fast `ubuntu-latest` runners (the Go sharing backend is not shipped as a Windows release binary).
  - On routine PRs, `desktop` (`windows-latest`) tests and builds the C++ audio engine and native `uiohook` addon without running Electron/Velopack packaging.
  - On `main` pushes, `v*` tags, and `workflow_dispatch`, `desktop` also builds `//ui:build //ui:package`, verifies all bundled resources inside `bazel-bin/ui/dist/win-unpacked/resources/`, downloads the previous release for binary delta generation (`continue-on-error: true`), packs the Velopack `win` channel (`Ducks-win-Setup.exe`, full/delta `.nupkg`, `releases.win.json`), and (on `v*` tags) publishes everything atomically to GitHub Releases via `softprops/action-gh-release`.
  - **Production Audio Engine Selection**: Packaging defaults to the **Native Ducks Engine** (`--//audio:engine=native` in `audio/BUILD`). To switch the production engine in GitHub Actions without a code change, set the repository variable `DUCKS_AUDIO_ENGINE` (`native` or `juce`) under **Settings → Secrets and variables → Actions → Variables**, or pick `audio_engine` when running `workflow_dispatch`.

---

## Step-by-Step Release Process

### 1. Pre-flight Verification

1. Fetch `main` on `origin` and start from a clean release bookmark/branch:
   - **`jj`:**
     ```bash
     jj status
     jj git fetch
     jj new main@origin
     ```
   - **`git`:**
     ```bash
     git status
     git fetch origin main --prune
     git checkout -b release/vX.Y.Z origin/main
     ```
2. Run the full Bazel test suite and build:
   ```powershell
   bazel test --test_output=errors //backend/... //audio/... //ui/... //tools/...
   bazel build //backend/cmd:main //audio/ducks:main //third_party/javascript/uiohook:uiohook_js //ui:build //ui:package
   ```
3. Review commits since the previous release tag to decide whether this is a `patch`, `minor`, or `major` bump:
   - **`jj`:**
     ```bash
     jj tag list
     jj log -r '<PREV_TAG>..main@origin'
     ```
   - **`git`:**
     ```powershell
     git describe --tags --abbrev=0
     git log <PREV_TAG>..origin/main --oneline
     ```

### 2. Optional: Refresh Screenshots (UI Changes Only)

If visible UI changes landed since the last release, refresh any affected screenshots in `docs/assets/` (`dashboard.png`, `graph-editor.png`, `soundboard.png`, `search.png`, `settings.png`, `account.png`, `login.png`) and include them in the release PR commit.

### 3. Bump Version & Open Release PR

1. Run the version bump helper:
   ```powershell
   bazel run //tools:bump_version -- <patch|minor|major>
   ```
2. Review status and diff to confirm `ui/package.json`, `MODULE.bazel`, `audio/ducks/duck_juce.cc`, `docs/index.html`, and `docs/docs.html` all match `X.Y.Z`, then commit `chore(release): vX.Y.Z`:
   - **`jj`:**
     ```bash
     jj status
     jj diff --stat
     jj commit -m "chore(release): vX.Y.Z"
     jj bookmark set release/vX.Y.Z -r @-
     jj git push --bookmark release/vX.Y.Z
     ```
   - **`git`:**
     ```bash
     git status
     git diff --stat
     git add ui/package.json MODULE.bazel audio/ducks/duck_juce.cc docs/index.html docs/docs.html
     # If screenshots were refreshed:
     # git add docs/assets/
     git commit -m "chore(release): vX.Y.Z"
     git push -u origin release/vX.Y.Z
     ```
     > **Windows GPG gotcha (Git only):** If local commit signing fails with `gpg-agent: socket file removed`, temporarily disable `commit.gpgsign`, commit, and immediately re-enable it.
3. Open a PR targeting `main` titled `chore(release): vX.Y.Z`:
   ```bash
   gh pr create -R duhruh/ducks --title "chore(release): vX.Y.Z" --body "Release bump for Ducks vX.Y.Z."
   ```
   Wait for `CI Gate` to pass, then squash-merge:
   ```bash
   gh pr merge -R duhruh/ducks <number> --squash
   ```

### 4. Tag Merged `main` & Push `vX.Y.Z`

After the release PR is squash-merged into `main`:

- **`jj`:**
  ```bash
  jj git fetch
  jj log -r 'main@origin' --no-graph -T 'commit_id.short() ++ " " ++ description.first_line() ++ "\n"'
  jj tag set vX.Y.Z -r main@origin
  jj git push --tag vX.Y.Z
  ```
- **`git`:**
  ```bash
  git fetch origin main --prune
  git log -1 --oneline origin/main
  git tag -a vX.Y.Z origin/main -m "vX.Y.Z"
  git push origin vX.Y.Z
  ```
  > **Windows GPG gotcha (Git only):** If tag signing fails, temporarily disable `tag.gpgSign`, create the tag, and immediately re-enable it.

### 5. Monitor CI & Verify Release Assets

1. Watch the `Ducks Release` workflow triggered for `vX.Y.Z`:
   ```bash
   gh run list -R duhruh/ducks
   gh run watch -R duhruh/ducks <run-id>
   ```
   Wait until `UI Checks (lint, typecheck, test, build)`, `Test & Build Backend (Linux)`, `Test, Build & Package Desktop (win)`, and `Create GitHub Release` all pass.
2. *(Only if `docs/` changed)* Confirm `pages-build-deployment` on `main` succeeded so `https://duhruh.me/ducks/` is up to date.
3. Verify the published release assets:
   ```bash
   gh release view -R duhruh/ducks vX.Y.Z
   ```
   Confirm all expected assets are present:
   - `Ducks-win-Setup.exe`
   - `Ducks-X.Y.Z-full.nupkg`
   - `Ducks-X.Y.Z-delta.nupkg` *(starting from the 2nd Velopack release)*
   - `releases.win.json`

### 6. Write & Publish Curated Release Notes

Replace the auto-generated commit list with concise, user-facing release notes:

1. Write notes to a temporary file (`release-notes-vX.Y.Z.md`) using the template below.
2. Update the GitHub release:
   ```bash
   gh release edit -R duhruh/ducks vX.Y.Z --notes-file release-notes-vX.Y.Z.md
   ```
3. Delete the temporary file and verify a clean working copy:
   ```powershell
   Remove-Item release-notes-vX.Y.Z.md
   git status   # or: jj status
   ```

---

## Release Notes Template

```markdown
# Ducks vX.Y.Z: <Short Headline>

<1–2 sentence summary highlighting the main value of this release.>

### What's New
- **<Feature Name>**: <Concise, user-focused explanation.>

### Fixes & Improvements
- **<Fix Title>**: <What was improved or resolved.>

### Docs & Tooling
- **<Item>**: <Brief summary of website, docs, or CI updates.>

---

**Full Changelog**: https://github.com/duhruh/ducks/compare/vPREV...vX.Y.Z
```

---

## Known Pitfalls & Conventions

- **Bundled resources**: Every packaged build must include `resources/bin/ducks-engine.exe`, `resources/config/ducks.default.toml`, `resources/native/uiohook/uiohook.node`, and `resources/proto/audio.proto`. CI explicitly verifies all four before running `vpk pack`.
- **Velopack `win` channel & first release**: Clients fetch `https://github.com/duhruh/ducks/releases/latest/download/releases.win.json` directly (no GitHub Pages dependency for auto-updates). `vpk download github` uses `continue-on-error: true`, so the first Velopack release ships full `.nupkg` only; deltas generate automatically from release #2 onward.
- **Unsigned build status**: Builds are currently unsigned (Windows SmartScreen warning on initial install). When signing credentials are ready, add `--signParams` / `--azureTrustedSignFile` above `vpk "[win]" pack` in `.github/workflows/release.yml`.
- **Child process cleanup on update**: Ducks closes `ducks-engine.exe`, stops `uiohook`, and closes gRPC streams before calling `waitExitThenApplyUpdate` so Windows file locks never block atomic updates.
