import waitOn from "wait-on";
import chalk from "chalk";
import launcher, { getCommandOutput } from "./launcher.mjs";
import nodeAbi from "node-abi";

const reactScripts = "node_modules/react-scripts/bin/react-scripts.js";
const electron = "node_modules/electron/cli.js";

const log = (tag, color) => (msg) => {
  msg
    .toString()
    .split(/\r?\n/)
    .forEach((s) => {
      console.log(color(`[${tag}] `) + s);
    });
};

const devserverLogger = log("devserver", chalk.green);

const reactUrl = "http://127.0.0.1:3000";

async function main() {
  try {
    startReact();
    devserverLogger(
      `Waiting for React app to become available at ${reactUrl}.`
    );
    await waitOn({
      resources: [reactUrl],
    });
    devserverLogger(`React app is now available!`);
    startElectron();
  } catch (e) {
    devserverLogger(e);
  }
}

async function startReact() {
  const reactLogger = log("react", chalk.red);
  launcher(reactScripts, ["start"], {
    stderr: reactLogger,
    stdout: reactLogger,
    close: reactLogger,
  });
}

async function startElectron() {
  const electronLogger = log("electron", chalk.blue);

  const { stdout } = await getCommandOutput(electron, ["--version"]);

  const abi = nodeAbi.getAbi(stdout.trim().replaceAll("v", ""), "electron");
  const emsg = `
Starting Electron development ⚛️ ...

    ABI:     ${abi}
    Version: ${stdout.trim()}
    Docs:    https://www.electronjs.org/docs/latest
`;
  electronLogger(emsg);

  launcher(electron, ["."], {
    stderr: electronLogger,
    stdout: electronLogger,
    close: electronLogger,
  });
}

main();
