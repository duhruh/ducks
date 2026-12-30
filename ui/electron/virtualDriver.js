const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { app, ipcMain } = require("electron");
const logger = require("./logger");

function resolveInstallerPath() {
  const candidates = [];
  if (app && app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "bin", "ducks-vac-installer.exe"));
  }
  const repoRoot = path.resolve(__dirname, "../..");
  candidates.push(
    path.join(repoRoot, "bazel-bin", "tools", "ducks_vac_installer", "ducks-vac-installer.exe")
  );
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

function resolveDriverInfPath() {
  const candidates = [];
  if (app && app.isPackaged && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "driver", "ducks_vac", "ducks_vac.inf"));
  }
  const repoRoot = path.resolve(__dirname, "../..");
  candidates.push(
    path.join(repoRoot, "bazel-bin", "driver", "ducks_vac", "test-signed", "ducks_vac.inf")
  );
  candidates.push(
    path.join(repoRoot, "bazel-bin", "driver", "ducks_vac", "staged", "ducks_vac.inf")
  );
  candidates.push(path.join(repoRoot, "driver", "ducks_vac", "signed", "ducks_vac.inf"));
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

function defaultUnavailableStatus(message) {
  return {
    ok: false,
    driverInstalled: false,
    deviceNodePresent: false,
    deviceStatus: 0,
    problemCode: 0,
    testSigningEnabled: false,
    secureBootEnabled: false,
    isElevated: false,
    packageFound: false,
    packageSignature: "missing",
    infPath: "",
    endpoints: [
      "Ducks Microphone",
      "Ducks Game",
      "Ducks Chat",
      "Ducks Media",
      "Ducks Stream",
    ],
    message,
  };
}

function parseJsonSafe(raw) {
  try {
    return JSON.parse(String(raw || "").trim());
  } catch {
    return null;
  }
}

function runStatus() {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve(defaultUnavailableStatus("Virtual audio driver is Windows-only."));
      return;
    }

    const installer = resolveInstallerPath();
    if (!installer) {
      resolve(defaultUnavailableStatus("ducks-vac-installer.exe was not found."));
      return;
    }

    const infPath = resolveDriverInfPath();
    const args = ["--status"];
    if (infPath) {
      args.push("--inf", infPath);
    }

    execFile(installer, args, { windowsHide: true, timeout: 10000 }, (err, stdout) => {
      const parsed = parseJsonSafe(stdout);
      if (parsed) {
        resolve(parsed);
        return;
      }
      logger.warn("virtualDriver.getStatus failed", { err: err?.message, stdout });
      resolve(defaultUnavailableStatus(err?.message || "Failed to query driver status."));
    });
  });
}

function quotePsArg(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function runElevatedCommand(commandArgs) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve({
        ok: false,
        code: "UNSUPPORTED_OS",
        message: "Virtual audio driver management is Windows-only.",
        rebootRequired: false,
      });
      return;
    }

    const installer = resolveInstallerPath();
    if (!installer) {
      resolve({
        ok: false,
        code: "INSTALLER_MISSING",
        message: "ducks-vac-installer.exe was not found.",
        rebootRequired: false,
      });
      return;
    }

    const outFile = path.join(
      os.tmpdir(),
      `ducks-vac-result-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    const fullArgs = [...commandArgs, "--output-file", outFile];
    const argListExpr = fullArgs.map((a) => quotePsArg(a)).join(", ");
    const psScript = [
      "$ErrorActionPreference = 'Stop'",
      `try {`,
      `  $proc = Start-Process -FilePath ${quotePsArg(installer)} -ArgumentList @(${argListExpr}) -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
      `  exit $proc.ExitCode`,
      `} catch {`,
      `  Write-Error $_.Exception.Message`,
      `  exit 1223`,
      `}`,
    ].join("; ");

    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psScript],
      { windowsHide: true, timeout: 120000 },
      (err, _stdout, stderr) => {
        try {
          if (fs.existsSync(outFile)) {
            const parsed = parseJsonSafe(fs.readFileSync(outFile, "utf8"));
            fs.unlinkSync(outFile);
            if (parsed) {
              resolve(parsed);
              return;
            }
          }
        } catch (readErr) {
          logger.warn("virtualDriver: failed reading elevated result", {
            err: readErr?.message,
          });
        }

        if (err && err.code === 1223) {
          resolve({
            ok: false,
            code: "UAC_CANCELLED",
            message: "Administrator permission prompt was cancelled.",
            rebootRequired: false,
          });
          return;
        }

        resolve({
          ok: false,
          code: "ELEVATED_FAILED",
          message:
            (stderr && String(stderr).trim()) ||
            err?.message ||
            "Driver command did not return a result.",
          rebootRequired: false,
        });
      }
    );
  });
}

function registerVirtualDriverHandlers() {
  ipcMain.handle("virtualDriver.getStatus", () => runStatus());

  ipcMain.handle("virtualDriver.install", async () => {
    const infPath = resolveDriverInfPath();
    if (!infPath) {
      return {
        ok: false,
        code: "INF_NOT_FOUND",
        message: "No built ducks_vac.inf driver package was found.",
        rebootRequired: false,
      };
    }
    return runElevatedCommand(["--install", infPath]);
  });

  ipcMain.handle("virtualDriver.uninstall", () => runElevatedCommand(["--uninstall"]));
}

module.exports = {
  registerVirtualDriverHandlers,
  resolveInstallerPath,
  resolveDriverInfPath,
};
