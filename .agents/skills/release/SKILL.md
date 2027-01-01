---
name: release
description: >-
  Prepare, tag, verify, and publish a new Ducks desktop release using either
  Jujutsu (`jj`) or Git (`git`), including synchronized version bumping,
  Bazel pre-flight checks, GitHub Actions CI monitoring, Velopack asset
  verification, and curated GitHub release notes. Use when the user asks to
  cut, create, bump, tag, or publish a release for this repository.
---

# Release Workflow

Read [RELEASE.md](../../../RELEASE.md) at the repository root before proceeding. It is the authoritative runbook for releases in this repository.

## VCS Detection & `gh` Usage

- If `.jj/` exists at the workspace root (or an ancestor), use **`jj`**. Otherwise, use **`git`**.
- Always pass `-R duhruh/ducks` to every `gh` command so commands work cleanly in both Git and non-colocated `jj` workspaces.

Execute every phase from `RELEASE.md` in order:

1. **Pre-flight checks**: Start from a clean branch/bookmark synced with `main` on `origin`, run `bazel test --test_output=errors //backend/... //audio/... //ui/... //tools/...` and `bazel build //backend/cmd:main //audio/ducks:main //third_party/javascript/uiohook:uiohook_js //ui:build //ui:package` (setting `BAZEL_SH`, `BAZEL_VS`, `BAZEL_VC` on Windows if needed), and review commits since the previous release tag.
2. **Optional screenshots**: Refresh affected screenshots in `docs/assets/` if UI changes warrant it.
3. **Bump version & open release PR**: Run `bazel run //tools:bump_version -- <patch|minor|major>`, verify `ui/package.json`, `MODULE.bazel`, `audio/ducks/duck_juce.cc`, `docs/index.html`, and `docs/docs.html`, commit `chore(release): vX.Y.Z`, push, open a PR targeting `main`, wait for `CI Gate` to pass, and squash-merge.
4. **Tag merged `main` & push `vX.Y.Z`**: Confirm the squashed release commit is at the tip of `main@origin` / `origin/main`, tag it `vX.Y.Z`, and push only the tag.
5. **Monitor CI & verify release assets**: Watch the `Ducks Release` workflow via `gh run list -R duhruh/ducks` and `gh run watch -R duhruh/ducks <run-id>`, verify `pages-build-deployment` if `docs/` changed, and confirm `Ducks-win-Setup.exe`, full/delta `.nupkg`, and `releases.win.json` via `gh release view -R duhruh/ducks vX.Y.Z`.
6. **Publish curated release notes**: Write notes using the template in `RELEASE.md`, run `gh release edit -R duhruh/ducks vX.Y.Z --notes-file ...`, delete the temporary file, and confirm a clean working copy.
