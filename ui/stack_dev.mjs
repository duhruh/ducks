import fs from "fs";
import os from "os";
import path from "path";
import waitOn from "wait-on";
import chalk from "chalk";
import launcher, {
  getBinaryOutput,
  getCommandOutput,
  killProcessTree,
  launchBinary,
} from "./launcher.mjs";

const viteBin = "node_modules/vite/bin/vite.js";
const electronCli = "node_modules/electron/cli.js";
const backendHost = "127.0.0.1";
const backendGrpcPort = 8080;
const backendHttpPort = 8081;
const audioPort = 50051;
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

const stackLogger = log("stack", chalk.yellow);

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

function createRuntimeBackendConfig(templatePath, sqlitePath) {
  const raw = fs.readFileSync(templatePath, "utf8");
  const normalizedSqlite = sqlitePath.replace(/\\/g, "/");
  const patched = raw.replace(
    /^name\s*=\s*".*"/m,
    `name = "${normalizedSqlite}"`
  );
  const tempPath = path.join(os.tmpdir(), `ducks-backend-dev-${process.pid}.toml`);
  fs.writeFileSync(tempPath, patched, "utf8");
  return tempPath;
}

let backendProc = null;
let audioProc = null;
let viteProc = null;
let electronProc = null;
let tempBackendConfig = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  stackLogger("Shutting down full stack...");
  killProcessTree(electronProc);
  killProcessTree(viteProc);
  killProcessTree(audioProc);
  killProcessTree(backendProc);
  if (tempBackendConfig && fs.existsSync(tempBackendConfig)) {
    try {
      fs.unlinkSync(tempBackendConfig);
    } catch {
      // Ignore cleanup errors on exit.
    }
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function main() {
  const workspaceDir = process.env.BUILD_WORKSPACE_DIRECTORY || process.cwd();
  const sqlitePath = path.join(workspaceDir, ".ducks-dev.db");

  const backendBin = resolveFromRunfiles(process.env.BACKEND_BIN);
  const backendTemplate = resolveFromRunfiles(process.env.BACKEND_CONFIG);
  const audioBin = resolveFromRunfiles(process.env.AUDIO_BIN);
  const runfilesAudioConfig = resolveFromRunfiles(process.env.AUDIO_CONFIG);
  const userAudioConfig = path.join(workspaceDir, "audio", "ducks.toml");
  const audioConfig = fs.existsSync(userAudioConfig)
    ? userAudioConfig
    : runfilesAudioConfig;

  if (!backendBin || !backendTemplate) {
    stackLogger("Missing backend binary or ducks.dev.toml in runfiles.");
    shutdown(1);
    return;
  }
  if (!audioBin || !audioConfig) {
    stackLogger("Missing audio engine binary or config TOML in runfiles.");
    shutdown(1);
    return;
  }

  try {
    tempBackendConfig = createRuntimeBackendConfig(backendTemplate, sqlitePath);

    stackLogger("1/4 Starting Go backend with persistent SQLite and seed data...");
    const backendLogger = log("backend", chalk.cyan);
    backendProc = launchBinary(
      backendBin,
      ["-config", tempBackendConfig, "-seed"],
      {
        stdout: backendLogger,
        stderr: backendLogger,
        close: (code) => {
          if (!shuttingDown) {
            backendLogger(`exited unexpectedly with code ${code}`);
            shutdown(typeof code === "number" ? code : 1);
          }
        },
      }
    );
    await waitOn({ resources: [`tcp:${backendHost}:${backendHttpPort}`] });
    stackLogger(`Backend ready at http://${backendHost}:${backendHttpPort} (gRPC :${backendGrpcPort})`);

    stackLogger("2/4 Starting C++ JUCE audio engine...");
    const audioLogger = log("audio", chalk.magenta);
    audioProc = launchBinary(
      audioBin,
      ["--config", audioConfig],
      {
        stdout: audioLogger,
        stderr: audioLogger,
        close: (code) => {
          if (!shuttingDown) {
            audioLogger(`exited unexpectedly with code ${code}`);
            shutdown(typeof code === "number" ? code : 1);
          }
        },
      }
    );
    await waitOn({ resources: [`tcp:${backendHost}:${audioPort}`] });
    stackLogger(`Audio engine ready at ${backendHost}:${audioPort}`);

    stackLogger("3/4 Starting Vite dev server...");
    const viteLogger = log("vite", chalk.red);
    const viteEnv = {
      ...process.env,
      VITE_ENABLE_CLOUD_ACCOUNTS:
        process.env.VITE_ENABLE_CLOUD_ACCOUNTS ?? "true",
      VITE_DUCKS_URL:
        process.env.VITE_DUCKS_URL ?? `${backendHost}:${audioPort}`,
      VITE_AUTH_URL:
        process.env.VITE_AUTH_URL ?? `http://${backendHost}:${backendHttpPort}`,
      VITE_GRAPH_URL:
        process.env.VITE_GRAPH_URL ?? `http://${backendHost}:${backendHttpPort}`,
    };
    viteProc = launcher(
      viteBin,
      ["--host", backendHost, "--port", "5173"],
      {
        stdout: viteLogger,
        stderr: viteLogger,
        close: (code) => {
          if (!shuttingDown) {
            viteLogger(`exited unexpectedly with code ${code}`);
            shutdown(typeof code === "number" ? code : 1);
          }
        },
      },
      { env: viteEnv }
    );
    await waitOn({ resources: [viteUrl] });
    stackLogger(`Vite ready at ${viteUrl}`);

    stackLogger("4/4 Launching Electron desktop app...");
    const electronLogger = log("electron", chalk.blue);
    const directElectronBin = resolveFromRunfiles(process.env.ELECTRON_BIN);
    const electronEnv = {
      ...process.env,
      VITE_DEV_SERVER_URL: viteUrl,
      VITE_DUCKS_URL: `${backendHost}:${audioPort}`,
      VITE_AUTH_URL: `http://${backendHost}:${backendHttpPort}`,
      VITE_GRAPH_URL: `http://${backendHost}:${backendHttpPort}`,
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
Ducks Full-Stack Dev Environment Ready

    Electron:     ${version}
    UI (Vite):    ${viteUrl}
    Backend HTTP: http://${backendHost}:${backendHttpPort}
    Backend gRPC: ${backendHost}:${backendGrpcPort}
    Audio Engine: ${backendHost}:${audioPort}
    Audio Config: ${audioConfig}
    SQLite DB:    ${sqlitePath}
    Seeded Login: dev@ducks.audio / ducks123

Press Ctrl-C (or close the Electron window) to stop all services.
`;
    stackLogger(banner);

    const handlers = {
      stdout: electronLogger,
      stderr: electronLogger,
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
  } catch (err) {
    stackLogger(String(err));
    shutdown(1);
  }
}

main();
