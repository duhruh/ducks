import waitOn from "wait-on";
import chalk from "chalk";
import launcher, { getCommandOutput } from "./launcher.mjs";

const viteBin = "node_modules/vite/bin/vite.js";
const electronBin = "node_modules/electron/cli.js";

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
const viteUrl = "http://127.0.0.1:5173";

async function main() {
  try {
    startVite();
    devserverLogger(`Waiting for Vite dev server at ${viteUrl}.`);
    await waitOn({
      resources: [viteUrl],
    });
    devserverLogger("Vite dev server is now available!");
    await startElectron();
  } catch (e) {
    devserverLogger(String(e));
  }
}

function startVite() {
  const viteLogger = log("vite", chalk.red);
  launcher(viteBin, ["--host", "127.0.0.1", "--port", "5173"], {
    stderr: viteLogger,
    stdout: viteLogger,
    close: viteLogger,
  });
}

async function startElectron() {
  const electronLogger = log("electron", chalk.blue);
  const { stdout } = await getCommandOutput(electronBin, ["--version"]);
  electronLogger(`Starting Electron ${stdout.trim()}...`);

  launcher(electronBin, ["."], {
    stderr: electronLogger,
    stdout: electronLogger,
    close: electronLogger,
  });
}

main();
