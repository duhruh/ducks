import chalk from "chalk";
import launcher, { killProcessTree } from "./launcher.mjs";

const tag = process.argv[2];
const tool = process.argv[3];
const args = process.argv.slice(4);

const colors = [
  chalk.red,
  chalk.green,
  chalk.blue,
  chalk.magenta,
  chalk.cyan,
  chalk.white,
];

const color = colors[Math.floor(Math.random() * colors.length)];

const log = (label, colorFn) => (msg) => {
  msg
    .toString()
    .split(/\r?\n/)
    .forEach((s) => {
      if (s.length > 0) {
        console.log(colorFn(`[${label}] `) + s);
      }
    });
};

const l = log(tag, color);

const childProc = launcher(tool, args, {
  stderr: l,
  stdout: l,
  close: (code) => {
    if (!shuttingDown) {
      l(`exited with code ${code}`);
      process.exit(typeof code === "number" ? code : 0);
    }
  },
});

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  killProcessTree(childProc);
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
