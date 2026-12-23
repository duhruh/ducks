import fs from "fs";
import path from "path";
import waitOn from "wait-on";
import chalk from "chalk";
import launcher, {
  getBinaryOutput,
  getCommandOutput,
  launchBinary,
} from "./launcher.mjs";

const viteBin = "node_modules/vite/bin/vite.js";
const electronCli = "node_modules/electron/cli.js";
const viteUrl = "http://127.0.0.1:5173";

const log = (tag, color) => (msg) => {
  msg
    .toString()
    .split(/\r?\n/)
    .forEach((s) => {
      if (s.length > 0) {
        console.log(color(`[${tag}] `) + s);
      }
    });
};

const devserverLogger = log("devserver", chalk.green);

function resolveFromRunfiles(rlocationPath) {
  if (!rlocationPath) {
    return null;
  }
  const candidates = [rlocationPath];
  for (const base of [
    process.env.RUNFILES_DIR,
    process.env.JS_BINARY__RUNFILES,
    process.env.JS_BINARY__EXECROOT,
  ]) {
    if (base) {
      candidates.push(path.resolve(base, rlocationPath));
    }
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  if (
    process.env.RUNFILES_MANIFEST_FILE &&
    fs.existsSync(process.env.RUNFILES_MANIFEST_FILE)
  ) {
    const lines = fs
      .readFileSync(process.env.RUNFILES_MANIFEST_FILE, "utf8")
      .split(/\r?\n/);
    for (const line of lines) {
      const idx = line.indexOf(" ");
      if (idx > 0 && line.slice(0, idx) === rlocationPath) {
        const mapped = line.slice(idx + 1);
        if (fs.existsSync(mapped)) {
          return mapped;
        }
      }
    }
  }
  return null;
}

let viteProc = null;
let electronProc = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  if (electronProc && electronProc.exitCode === null && !electronProc.killed) {
    electronProc.kill();
  }
  if (viteProc && viteProc.exitCode === null && !viteProc.killed) {
    viteProc.kill();
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function main() {
  try {
    viteProc = startVite();
    devserverLogger(`Waiting for Vite dev server at ${viteUrl}.`);
    await waitOn({
      resources: [viteUrl],
    });
    devserverLogger("Vite dev server is now available!");
    await startElectron();
  } catch (e) {
    devserverLogger(String(e));
    shutdown(1);
  }
}

function startVite() {
  const viteLogger = log("vite", chalk.red);
  return launcher(viteBin, ["--host", "127.0.0.1", "--port", "5173"], {
    stderr: viteLogger,
    stdout: viteLogger,
    close: (code) => {
      if (!shuttingDown) {
        viteLogger(`exited with code ${code}`);
      }
    },
  });
}

async function startElectron() {
  const electronLogger = log("electron", chalk.blue);
  const directElectronBin = resolveFromRunfiles(process.env.ELECTRON_BIN);
  const electronEnv = {
    ...process.env,
    VITE_DEV_SERVER_URL: viteUrl,
  };

  let version = "unknown";
  if (directElectronBin) {
    const { stdout } = await getBinaryOutput(directElectronBin, ["--version"], {
      env: electronEnv,
    });
    version = stdout.trim();
  } else {
    const { stdout } = await getCommandOutput(electronCli, ["--version"], {
      env: electronEnv,
    });
    version = stdout.trim();
  }

  const banner = `
Starting Electron development...

    Version:  ${version}
    Node:     ${process.version}
    Native:   Node-API (N-API ABI-stable, no Electron ABI rebuild needed)
    Vite URL: ${viteUrl}
    Docs:     https://www.electronjs.org/docs/latest
`;
  electronLogger(banner);

  const handlers = {
    stderr: electronLogger,
    stdout: electronLogger,
    close: (code) => {
      electronLogger(`exited with code ${code}`);
      shutdown(typeof code === "number" ? code : 0);
    },
  };

  if (directElectronBin) {
    electronProc = launchBinary(directElectronBin, ["."], handlers, {
      env: electronEnv,
    });
  } else {
    electronProc = launcher(electronCli, ["."], handlers, {
      env: electronEnv,
    });
  }
}

main();
