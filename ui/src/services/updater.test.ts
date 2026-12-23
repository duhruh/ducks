import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

interface UpdateStatusLike {
  phase: string;
  currentVersion: string;
  targetVersion?: string;
  progress?: number;
  message: string;
  error?: string;
  isSimulated?: boolean;
  isManagedInstall?: boolean;
}

interface DucksUpdaterInstance {
  getStatus(): UpdateStatusLike;
  onStatusChange(listener: (status: UpdateStatusLike) => void): () => void;
  checkForUpdates(options?: { autoDownload?: boolean; timeoutMs?: number }): Promise<UpdateStatusLike>;
  downloadUpdate(): Promise<UpdateStatusLike>;
  applyUpdateAndRestart(options?: {
    beforeExit?: () => Promise<void>;
    minDisplayMs?: number;
  }): Promise<void>;
  applyUpdateOnQuitIfPending(): void;
  runBootUpdateCheck(options?: {
    waitForSplashVisible?: () => Promise<void>;
    minDisplayMs?: number;
    isPostUpdate?: boolean;
    beforeRestart?: () => Promise<void>;
  }): Promise<{ shouldRestart: boolean }>;
}

const require = createRequire(import.meta.url);
const { DucksUpdater } = require("../../electron/updater.js") as {
  DucksUpdater: new (deps?: Record<string, unknown>) => DucksUpdaterInstance;
};

describe("DucksUpdater", () => {
  it("reports up-to-date in unmanaged dev mode", async () => {
    const updater = new DucksUpdater({
      isPackaged: () => false,
      getAppVersion: () => "0.1.0",
      sleep: async () => {},
    });

    const result = await updater.checkForUpdates();
    expect(result.phase).toBe("up-to-date");
    expect(result.isManagedInstall).toBe(false);
    expect(result.currentVersion).toBe("0.1.0");
  });

  it("checks, downloads, and applies an update with clean teardown", async () => {
    const updateInfo = {
      TargetFullRelease: { Version: "0.2.0" },
    };
    const downloadUpdateAsync = vi.fn(
      async (_info: unknown, onProgress: (perc: number) => void) => {
        onProgress(25);
        onProgress(70);
        onProgress(100);
      }
    );
    const waitExitThenApplyUpdate = vi.fn();
    const quit = vi.fn();
    const beforeExit = vi.fn(async () => {});

    const updater = new DucksUpdater({
      isPackaged: () => true,
      getAppVersion: () => "0.1.0",
      sleep: async () => {},
      quit,
      createManager: () => ({
        getCurrentVersion: () => "0.1.0",
        getAppId: () => "Ducks",
        isPortable: () => false,
        getUpdatePendingRestart: () => null,
        checkForUpdatesAsync: async () => updateInfo,
        downloadUpdateAsync,
        waitExitThenApplyUpdate,
      }),
    });

    const phases: string[] = [];
    updater.onStatusChange((s) => phases.push(s.phase));

    const checkRes = await updater.checkForUpdates();
    expect(checkRes.phase).toBe("available");
    expect(checkRes.targetVersion).toBe("0.2.0");

    const dlRes = await updater.downloadUpdate();
    expect(dlRes.phase).toBe("ready");
    expect(dlRes.progress).toBe(100);
    expect(downloadUpdateAsync).toHaveBeenCalledTimes(1);

    await updater.applyUpdateAndRestart({ beforeExit, minDisplayMs: 0 });
    expect(beforeExit).toHaveBeenCalledTimes(1);
    expect(waitExitThenApplyUpdate).toHaveBeenCalledWith(
      updateInfo.TargetFullRelease,
      true,
      true,
      ["--post-update"]
    );
    expect(quit).toHaveBeenCalledTimes(1);
    expect(phases).toContain("checking");
    expect(phases).toContain("available");
    expect(phases).toContain("downloading");
    expect(phases).toContain("ready");
    expect(phases).toContain("installing");
  });

  it("schedules apply-on-quit only once when an update is ready", async () => {
    const target = { Version: "0.3.0" };
    const waitExitThenApplyUpdate = vi.fn();

    const updater = new DucksUpdater({
      isPackaged: () => true,
      getAppVersion: () => "0.2.0",
      sleep: async () => {},
      createManager: () => ({
        getCurrentVersion: () => "0.2.0",
        getAppId: () => "Ducks",
        isPortable: () => false,
        getUpdatePendingRestart: () => target,
        checkForUpdatesAsync: async () => null,
        downloadUpdateAsync: async () => {},
        waitExitThenApplyUpdate,
      }),
    });

    const res = await updater.checkForUpdates();
    expect(res.phase).toBe("ready");

    updater.applyUpdateOnQuitIfPending();
    updater.applyUpdateOnQuitIfPending();
    expect(waitExitThenApplyUpdate).toHaveBeenCalledTimes(1);
    expect(waitExitThenApplyUpdate).toHaveBeenCalledWith(target, true, false);
  });

  it("handles offline errors gracefully during boot splash check", async () => {
    const updater = new DucksUpdater({
      isPackaged: () => true,
      getAppVersion: () => "0.1.0",
      sleep: async () => {},
      createManager: () => ({
        getCurrentVersion: () => "0.1.0",
        getAppId: () => "Ducks",
        isPortable: () => false,
        getUpdatePendingRestart: () => null,
        checkForUpdatesAsync: async () => {
          throw new Error("Network unreachable");
        },
        downloadUpdateAsync: async () => {},
        waitExitThenApplyUpdate: vi.fn(),
      }),
    });

    const res = await updater.runBootUpdateCheck({ minDisplayMs: 0 });
    expect(res.shouldRestart).toBe(false);
    expect(updater.getStatus().phase).toBe("error");
    expect(updater.getStatus().error).toContain("Network unreachable");
  });
});
