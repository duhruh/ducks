let app = null;
try {
  const electron = require("electron");
  if (electron && typeof electron === "object") {
    app = electron.app || null;
  }
} catch {
  app = null;
}
const { logger } = require("./logger");

const DEFAULT_UPDATE_FEED_URL =
  "https://github.com/duhruh/ducks/releases/latest/download";

const DEFAULT_MIN_SPLASH_MS = 3200;
const DEFAULT_MIN_APPLY_SPLASH_MS = 2800;
const DEFAULT_MIN_POST_UPDATE_SPLASH_MS = 2800;
const SPLASH_OUTRO_READY_MS = 850;
const SPLASH_OUTRO_ERROR_MS = 950;
const SPLASH_OUTRO_DOWNLOAD_ERROR_MS = 1200;
const SPLASH_OUTRO_POST_UPDATE_MS = 950;

const DOWNLOAD_STALL_THRESHOLD_MS = 1200;
const DOWNLOAD_TRICKLE_INTERVAL_MS = 350;
const DOWNLOAD_TRICKLE_MAX_PROGRESS = 95;
const DOWNLOAD_COMPLETE_SETTLE_MS = 280;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let velopackInitialized = false;
let launchedViaVelopackHook = false;

function wasLaunchedAfterVelopackUpdate() {
  return launchedViaVelopackHook;
}

function initVelopackApp() {
  if (velopackInitialized) {
    return;
  }
  if (
    process.env.VITEST === "true" ||
    process.env.NODE_ENV === "test" ||
    !app?.isPackaged
  ) {
    return;
  }
  velopackInitialized = true;
  try {
    const { VelopackApp } = require("velopack");
    VelopackApp.build()
      .setAutoApplyOnStartup(false)
      .onRestarted(() => {
        launchedViaVelopackHook = true;
      })
      .onFirstRun(() => {
        launchedViaVelopackHook = true;
      })
      .setLogger((level, msg) => {
        if (level === "error" || level === "warn") {
          logger.warn(`[Velopack:${level}] ${msg}`);
        }
      })
      .run();
  } catch (err) {
    logger.warn("VelopackApp startup hook skipped or failed", {
      error: err?.message || String(err),
    });
  }
}

function defaultCreateManager(url, timeoutMs) {
  try {
    const velopack = require("velopack");
    const isLocalPath =
      !url.startsWith("http://") && !url.startsWith("https://");
    const source = isLocalPath
      ? url
      : new velopack.HttpSource(url, {
          Headers: [],
          TimeoutMilliseconds: timeoutMs,
        });
    const options = {
      AllowVersionDowngrade: false,
      MaximumDeltasBeforeFallback: 10,
    };
    return new velopack.UpdateManager(source, options);
  } catch (err) {
    logger.warn("Velopack UpdateManager unavailable (unmanaged/dev install)", {
      error: err?.message || String(err),
    });
    return null;
  }
}

function getTargetVersion(update) {
  if (update && update.TargetFullRelease && update.TargetFullRelease.Version) {
    return update.TargetFullRelease.Version;
  }
  return update?.Version || "";
}

function withTimeout(promise, timeoutMs, label) {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

class DucksUpdater {
  constructor(deps = {}) {
    this.deps = {
      createManager: deps.createManager ?? defaultCreateManager,
      getAppVersion: deps.getAppVersion ?? (() => (app?.getVersion ? app.getVersion() : "0.0.0")),
      isPackaged: deps.isPackaged ?? (() => Boolean(app?.isPackaged)),
      relaunch:
        deps.relaunch ??
        ((args) => app.relaunch({ args: args ?? process.argv.slice(1) })),
      exit: deps.exit ?? ((code = 0) => app.exit(code)),
      quit: deps.quit ?? (() => app.quit()),
      onBeforeQuit: deps.onBeforeQuit ?? (() => {}),
      feedUrl:
        deps.feedUrl ??
        (process.env.DUCKS_UPDATE_URL || DEFAULT_UPDATE_FEED_URL),
      sleep: deps.sleep ?? defaultSleep,
      now: deps.now ?? (() => Date.now()),
    };

    this.status = {
      phase: "idle",
      currentVersion: this.safeVersion(),
      message: "Ready",
      isManagedInstall: this.deps.isPackaged(),
    };
    this.pendingUpdate = null;
    this.pendingAsset = null;
    this.updateAppliedOnExit = false;
    this.activeDownload = null;
    this.bootCheckPromise = null;
    this.previewRunning = false;
    this.listeners = new Set();
  }

  safeVersion() {
    try {
      return this.deps.getAppVersion();
    } catch {
      return "0.0.0";
    }
  }

  getStatus() {
    return { ...this.status };
  }

  onStatusChange(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  buildStatusSnapshot(partial) {
    return {
      ...this.status,
      currentVersion: this.safeVersion(),
      ...partial,
    };
  }

  emit(partial) {
    this.status = this.buildStatusSnapshot(partial);
    const snapshot = this.getStatus();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        logger.error("Error in update status listener", {
          error: err?.message || String(err),
        });
      }
    }
    return snapshot;
  }

  isSimulationMode() {
    return process.env.DUCKS_DEBUG_UPDATE === "true";
  }

  createActiveManager(timeoutMs) {
    if (!this.deps.isPackaged() && !process.env.DUCKS_UPDATE_URL) {
      return null;
    }
    return this.deps.createManager(this.deps.feedUrl, timeoutMs);
  }

  async checkForUpdates(options = {}) {
    if (this.bootCheckPromise) {
      await this.bootCheckPromise;
      return this.getStatus();
    }
    return this.performCheckForUpdates(options);
  }

  async performCheckForUpdates(options = {}) {
    const timeoutMs = options.timeoutMs ?? 10000;
    const checkingMessage = options.checkingMessage ?? "Checking for updates...";
    const emitTerminal = (partial) =>
      options.deferTerminalEmit
        ? this.buildStatusSnapshot(partial)
        : this.emit(partial);

    if (this.isSimulationMode()) {
      this.emit({
        phase: "checking",
        progress: undefined,
        error: undefined,
        isSimulated: true,
        isManagedInstall: true,
        message: checkingMessage,
      });
      await this.deps.sleep(450);
      this.pendingUpdate = null;
      this.pendingAsset = null;
      const available = this.emit({
        phase: "available",
        targetVersion: "9.9.9-debug",
        progress: undefined,
        error: undefined,
        isSimulated: true,
        isManagedInstall: true,
        message: "Update v9.9.9-debug available",
      });
      if (options.autoDownload) {
        return this.downloadUpdate();
      }
      return available;
    }

    const manager = this.createActiveManager(timeoutMs);
    if (!manager) {
      return emitTerminal({
        phase: "up-to-date",
        targetVersion: undefined,
        progress: undefined,
        error: undefined,
        isSimulated: false,
        isManagedInstall: false,
        message: "Running in local/unmanaged mode",
      });
    }

    const pendingRestart = manager.getUpdatePendingRestart();
    if (pendingRestart) {
      this.pendingAsset = pendingRestart;
      return this.emit({
        phase: "ready",
        targetVersion: pendingRestart.Version,
        progress: 100,
        error: undefined,
        isSimulated: false,
        isManagedInstall: true,
        message: `Ducks v${pendingRestart.Version} is ready to install`,
      });
    }

    this.emit({
      phase: "checking",
      progress: undefined,
      error: undefined,
      isSimulated: false,
      isManagedInstall: true,
      message: checkingMessage,
    });

    try {
      const updateInfo = await withTimeout(
        manager.checkForUpdatesAsync(),
        timeoutMs,
        "Update check"
      );

      if (!updateInfo) {
        this.pendingUpdate = null;
        this.pendingAsset = null;
        return emitTerminal({
          phase: "up-to-date",
          targetVersion: undefined,
          progress: undefined,
          error: undefined,
          isSimulated: false,
          isManagedInstall: true,
          message: "Ducks is up to date",
        });
      }

      const targetVersion = getTargetVersion(updateInfo);
      this.pendingUpdate = updateInfo;
      this.pendingAsset = updateInfo.TargetFullRelease;

      const available = this.emit({
        phase: "available",
        targetVersion,
        progress: undefined,
        error: undefined,
        isSimulated: false,
        isManagedInstall: true,
        message: `Update v${targetVersion} available`,
      });

      if (options.autoDownload) {
        return this.downloadUpdate();
      }
      return available;
    } catch (err) {
      const errorMsg = err?.message || String(err);
      logger.error("Update check failed", { error: errorMsg });
      return emitTerminal({
        phase: "error",
        progress: undefined,
        error: errorMsg,
        isSimulated: false,
        isManagedInstall: true,
        message: "Could not check for updates",
      });
    }
  }

  async downloadUpdate() {
    if (this.activeDownload) {
      return this.activeDownload;
    }

    const simulated = this.isSimulationMode() || Boolean(this.status.isSimulated);
    const targetVersion =
      this.status.targetVersion ||
      (this.pendingUpdate ? getTargetVersion(this.pendingUpdate) : undefined) ||
      (simulated ? "9.9.9-debug" : undefined);

    if (
      this.status.phase === "ready" &&
      targetVersion &&
      this.status.targetVersion === targetVersion
    ) {
      return this.getStatus();
    }

    this.activeDownload = (async () => {
      if (simulated) {
        const simVersion = targetVersion || "9.9.9-debug";
        for (let progress = 0; progress <= 100; progress += 5) {
          this.emit({
            phase: "downloading",
            targetVersion: simVersion,
            progress,
            error: undefined,
            isSimulated: true,
            isManagedInstall: true,
            message: `Downloading Ducks v${simVersion}...`,
          });
          if (progress < 100) {
            await this.deps.sleep(100);
          }
        }
        return this.emit({
          phase: "ready",
          targetVersion: simVersion,
          progress: 100,
          error: undefined,
          isSimulated: true,
          isManagedInstall: true,
          message: `Ducks v${simVersion} is ready to install`,
        });
      }

      if (!this.pendingUpdate) {
        return this.emit({
          phase: "error",
          error: "No pending update to download",
          message: "No pending update available",
        });
      }

      const manager = this.createActiveManager(0);
      if (!manager) {
        return this.emit({
          phase: "error",
          error: "Velopack updater unavailable",
          isManagedInstall: false,
          message: "Updates require a Velopack install",
        });
      }

      const version = getTargetVersion(this.pendingUpdate);
      this.emit({
        phase: "downloading",
        targetVersion: version,
        progress: 0,
        error: undefined,
        isSimulated: false,
        isManagedInstall: true,
        message: `Downloading Ducks v${version}...`,
      });

      let lastRawProgress = 0;
      let displayedProgress = 0;
      let lastRawProgressAt = this.deps.now();
      let isPatchingPhase = false;
      let stallTimer = setInterval(() => {
        if (
          lastRawProgress >= 50 &&
          lastRawProgress < 100 &&
          this.deps.now() - lastRawProgressAt >= DOWNLOAD_STALL_THRESHOLD_MS
        ) {
          const enteringPatching = !isPatchingPhase;
          isPatchingPhase = true;
          const nextProgress =
            displayedProgress < DOWNLOAD_TRICKLE_MAX_PROGRESS
              ? Math.min(
                  DOWNLOAD_TRICKLE_MAX_PROGRESS,
                  displayedProgress +
                    Math.max(
                      1,
                      Math.ceil(
                        (DOWNLOAD_TRICKLE_MAX_PROGRESS - displayedProgress) * 0.08
                      )
                    )
                )
              : displayedProgress;
          if (enteringPatching || nextProgress > displayedProgress) {
            displayedProgress = nextProgress;
            this.emit({
              phase: "downloading",
              targetVersion: version,
              progress: displayedProgress,
              error: undefined,
              isSimulated: false,
              isManagedInstall: true,
              message: `Applying patch & verifying Ducks v${version}...`,
            });
          }
        }
      }, DOWNLOAD_TRICKLE_INTERVAL_MS);

      try {
        await manager.downloadUpdateAsync(this.pendingUpdate, (perc) => {
          const clamped = Math.max(0, Math.min(100, Math.round(perc)));
          if (clamped < lastRawProgress) {
            isPatchingPhase = false;
            lastRawProgress = clamped;
            displayedProgress = clamped;
            lastRawProgressAt = this.deps.now();
            this.emit({
              phase: "downloading",
              targetVersion: version,
              progress: displayedProgress,
              error: undefined,
              isSimulated: false,
              isManagedInstall: true,
              message: `Downloading Ducks v${version}...`,
            });
          } else if (clamped > lastRawProgress) {
            lastRawProgress = clamped;
            lastRawProgressAt = this.deps.now();
            isPatchingPhase = false;
            displayedProgress = Math.max(displayedProgress, clamped);
            this.emit({
              phase: "downloading",
              targetVersion: version,
              progress: displayedProgress,
              error: undefined,
              isSimulated: false,
              isManagedInstall: true,
              message: `Downloading Ducks v${version}...`,
            });
          }
        });

        if (stallTimer) {
          clearInterval(stallTimer);
          stallTimer = null;
        }

        if (displayedProgress < 100) {
          this.emit({
            phase: "downloading",
            targetVersion: version,
            progress: 100,
            error: undefined,
            isSimulated: false,
            isManagedInstall: true,
            message: isPatchingPhase
              ? `Applying patch & verifying Ducks v${version}...`
              : `Downloading Ducks v${version}...`,
          });
          await this.deps.sleep(DOWNLOAD_COMPLETE_SETTLE_MS);
        }

        this.pendingAsset = this.pendingUpdate.TargetFullRelease;
        return this.emit({
          phase: "ready",
          targetVersion: version,
          progress: 100,
          error: undefined,
          isSimulated: false,
          isManagedInstall: true,
          message: `Ducks v${version} is ready to install`,
        });
      } catch (err) {
        const errorMsg = err?.message || String(err);
        logger.error("Update download failed", { error: errorMsg });
        return this.emit({
          phase: "error",
          error: errorMsg,
          isSimulated: false,
          isManagedInstall: true,
          message: "Download failed — please try again later",
        });
      } finally {
        if (stallTimer) {
          clearInterval(stallTimer);
          stallTimer = null;
        }
      }
    })();

    try {
      return await this.activeDownload;
    } finally {
      this.activeDownload = null;
    }
  }

  async applyUpdateAndRestart(options = {}) {
    const simulated = this.isSimulationMode() || Boolean(this.status.isSimulated);
    const version =
      this.status.targetVersion ||
      (this.pendingAsset ? this.pendingAsset.Version : undefined);

    const target = simulated
      ? null
      : this.pendingAsset ?? this.pendingUpdate?.TargetFullRelease;
    if (!simulated && !target) {
      this.updateAppliedOnExit = false;
      this.emit({
        phase: "error",
        error: "No downloaded update ready to apply",
        message: "No update ready to install",
      });
      throw new Error("No downloaded update ready to apply");
    }

    const manager = simulated ? null : this.createActiveManager(0);
    if (!simulated && !manager) {
      this.updateAppliedOnExit = false;
      throw new Error("Velopack updater unavailable");
    }

    this.updateAppliedOnExit = true;
    this.emit({
      phase: "installing",
      targetVersion: version,
      progress: 100,
      error: undefined,
      isSimulated: simulated,
      isManagedInstall: true,
      message: "Applying update & restarting...",
    });

    if (options.beforeExit) {
      await options.beforeExit();
    }

    const minDisplayMs = options.minDisplayMs ?? DEFAULT_MIN_APPLY_SPLASH_MS;
    if (minDisplayMs > 0) {
      await this.deps.sleep(minDisplayMs);
    }

    if (simulated) {
      const args = process.argv.slice(1).filter((a) => a !== "--post-update");
      args.push("--post-update");
      this.deps.relaunch(args);
      this.deps.exit(0);
      return;
    }

    manager.waitExitThenApplyUpdate(target, true, true, ["--post-update"]);
    this.deps.onBeforeQuit();
    this.deps.quit();
  }

  applyUpdateOnQuitIfPending() {
    if (this.updateAppliedOnExit) {
      return;
    }
    if (this.status.phase !== "ready") {
      return;
    }
    if (this.status.isSimulated) {
      return;
    }

    const target = this.pendingAsset ?? this.pendingUpdate?.TargetFullRelease;
    if (!target) {
      return;
    }

    const manager = this.createActiveManager(0);
    if (!manager) {
      return;
    }

    try {
      this.updateAppliedOnExit = true;
      manager.waitExitThenApplyUpdate(target, true, false);
    } catch (err) {
      this.updateAppliedOnExit = false;
      logger.error("Failed to schedule update on quit", {
        error: err?.message || String(err),
      });
    }
  }

  async runBootUpdateCheck(options = {}) {
    if (this.bootCheckPromise) {
      return this.bootCheckPromise;
    }

    this.bootCheckPromise = (async () => {
      const minDisplayMs =
        options.minDisplayMs ??
        (options.isPostUpdate
          ? DEFAULT_MIN_POST_UPDATE_SPLASH_MS
          : DEFAULT_MIN_SPLASH_MS);
      let splashVisibleAt = null;
      const recordSplashVisible = () => {
        splashVisibleAt = this.deps.now();
      };
      const splashVisiblePromise = options.waitForSplashVisible
        ? options.waitForSplashVisible().then(recordSplashVisible, recordSplashVisible)
        : (() => {
            recordSplashVisible();
            return Promise.resolve();
          })();

      const waitForMinimumLoading = async (outroMs) => {
        await splashVisiblePromise;
        const visibleSince = splashVisibleAt ?? this.deps.now();
        const targetLoadingMs = Math.max(0, minDisplayMs - outroMs);
        const remaining = Math.max(0, targetLoadingMs - (this.deps.now() - visibleSince));
        if (remaining > 0) {
          await this.deps.sleep(remaining);
        }
      };

      if (options.isPostUpdate) {
        const version = this.safeVersion();
        const isSimulated = this.isSimulationMode();
        const isManagedInstall = this.deps.isPackaged() || isSimulated;
        this.emit({
          phase: "installing",
          targetVersion: version,
          progress: 100,
          error: undefined,
          isSimulated,
          isManagedInstall,
          message: `Finalizing Ducks v${version}...`,
        });
        await waitForMinimumLoading(SPLASH_OUTRO_POST_UPDATE_MS);
        this.emit({
          phase: "up-to-date",
          targetVersion: undefined,
          progress: 100,
          error: undefined,
          isSimulated,
          isManagedInstall,
          message: `Updated to Ducks v${version}!`,
        });
        await this.deps.sleep(SPLASH_OUTRO_POST_UPDATE_MS);
        return { shouldRestart: false };
      }

      if (
        !this.isSimulationMode() &&
        !this.deps.isPackaged() &&
        !process.env.DUCKS_UPDATE_URL
      ) {
        this.emit({
          phase: "checking",
          targetVersion: undefined,
          progress: undefined,
          error: undefined,
          isSimulated: false,
          isManagedInstall: false,
          message: "Loading Ducks...",
        });
        await waitForMinimumLoading(SPLASH_OUTRO_READY_MS);
        this.emit({
          phase: "up-to-date",
          targetVersion: undefined,
          progress: undefined,
          error: undefined,
          isSimulated: false,
          isManagedInstall: false,
          message: "Opening your rack...",
        });
        await this.deps.sleep(SPLASH_OUTRO_READY_MS);
        return { shouldRestart: false };
      }

      const checkResult = await this.performCheckForUpdates({
        timeoutMs: 6000,
        checkingMessage: "Loading Ducks...",
        deferTerminalEmit: true,
      });

      if (checkResult.phase === "ready") {
        await this.applyUpdateAndRestart({
          beforeExit: async () => {
            await splashVisiblePromise;
            if (options.beforeRestart) {
              await options.beforeRestart();
            }
          },
        });
        return { shouldRestart: true };
      }

      if (checkResult.phase === "available") {
        const downloadResult = await this.downloadUpdate();
        if (downloadResult.phase === "ready") {
          await this.applyUpdateAndRestart({
            beforeExit: async () => {
              await splashVisiblePromise;
              if (options.beforeRestart) {
                await options.beforeRestart();
              }
            },
          });
          return { shouldRestart: true };
        }
        this.emit({
          phase: "error",
          error: downloadResult.error,
          isSimulated: downloadResult.isSimulated,
          isManagedInstall: downloadResult.isManagedInstall,
          message: "Could not update — opening your rack...",
        });
        await this.deps.sleep(SPLASH_OUTRO_DOWNLOAD_ERROR_MS);
        return { shouldRestart: false };
      }

      if (checkResult.phase === "error") {
        await waitForMinimumLoading(SPLASH_OUTRO_ERROR_MS);
        this.emit({
          phase: "error",
          targetVersion: undefined,
          progress: undefined,
          error: checkResult.error,
          isSimulated: checkResult.isSimulated,
          isManagedInstall: checkResult.isManagedInstall,
          message: "Offline — opening your rack...",
        });
        await this.deps.sleep(SPLASH_OUTRO_ERROR_MS);
        return { shouldRestart: false };
      }

      await waitForMinimumLoading(SPLASH_OUTRO_READY_MS);
      this.emit({
        phase: "up-to-date",
        targetVersion: undefined,
        progress: undefined,
        error: undefined,
        isSimulated: checkResult.isSimulated,
        isManagedInstall: checkResult.isManagedInstall,
        message: "Opening your rack...",
      });
      await this.deps.sleep(SPLASH_OUTRO_READY_MS);
      return { shouldRestart: false };
    })();

    try {
      return await this.bootCheckPromise;
    } finally {
      this.bootCheckPromise = null;
    }
  }

  async runSplashPreview() {
    if (this.previewRunning) {
      return;
    }
    this.previewRunning = true;
    const savedStatus = this.getStatus();
    try {
      this.emit({
        phase: "checking",
        targetVersion: undefined,
        progress: undefined,
        error: undefined,
        isSimulated: true,
        isManagedInstall: true,
        message: "Checking for updates...",
      });
      await this.deps.sleep(1900);

      for (let progress = 0; progress <= 100; progress += 4) {
        this.emit({
          phase: "downloading",
          targetVersion: "9.9.9-preview",
          progress,
          error: undefined,
          isSimulated: true,
          isManagedInstall: true,
          message: "Downloading Ducks v9.9.9-preview...",
        });
        await this.deps.sleep(65);
      }

      this.emit({
        phase: "ready",
        targetVersion: "9.9.9-preview",
        progress: 100,
        error: undefined,
        isSimulated: true,
        isManagedInstall: true,
        message: "Update ready — preparing restart...",
      });
      await this.deps.sleep(950);

      this.emit({
        phase: "up-to-date",
        targetVersion: undefined,
        progress: undefined,
        error: undefined,
        isSimulated: true,
        isManagedInstall: true,
        message: "Opening your rack...",
      });
      await this.deps.sleep(850);
    } finally {
      this.previewRunning = false;
      this.emit(savedStatus);
    }
  }
}

module.exports = {
  DEFAULT_UPDATE_FEED_URL,
  DEFAULT_MIN_SPLASH_MS,
  DEFAULT_MIN_APPLY_SPLASH_MS,
  DEFAULT_MIN_POST_UPDATE_SPLASH_MS,
  DOWNLOAD_STALL_THRESHOLD_MS,
  DOWNLOAD_TRICKLE_INTERVAL_MS,
  DOWNLOAD_TRICKLE_MAX_PROGRESS,
  DucksUpdater,
  initVelopackApp,
  wasLaunchedAfterVelopackUpdate,
};
