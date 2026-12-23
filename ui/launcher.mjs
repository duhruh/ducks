import child_process from "child_process";
import util from "util";

const execFile = util.promisify(child_process.execFile);

const node = process.execPath;

export function launchBinary(bin, args, { stdout, stderr, close }, opts = {}) {
  const proc = child_process.spawn(bin, args, opts);
  if (stdout) {
    proc.stdout.on("data", stdout);
  }
  if (stderr) {
    proc.stderr.on("data", stderr);
  }
  if (close) {
    proc.on("close", close);
  }
  return proc;
}

export function killProcessTree(proc) {
  if (!proc || !proc.pid || proc.exitCode !== null) {
    return;
  }
  try {
    if (process.platform === "win32") {
      child_process.spawnSync("taskkill", ["/T", "/F", "/PID", String(proc.pid)], {
        stdio: "ignore",
      });
    } else {
      proc.kill("SIGTERM");
    }
  } catch {
    // Process may have already exited.
  }
}

export async function getBinaryOutput(bin, args, opts = {}) {
  return await execFile(bin, args, opts);
}

export default function launcher(tool, args, handlers, opts = {}) {
  return launchBinary(node, [tool, ...args], handlers, opts);
}

export const getCommandOutput = async (tool, args, opts = {}) => {
  return await getBinaryOutput(node, [tool, ...args], opts);
};
