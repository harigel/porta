import path from "node:path";
import {
  commandName,
  ensureLogsDir,
  spawnLoggedProcess,
  terminateChild,
  waitForExit,
} from "./common.mjs";

const passHost = process.argv.includes("--host");

const logsDir = ensureLogsDir();
const webArgs = ["--filter", "@porta/web", "dev"];
if (passHost) {
  webArgs.push("--", "--host");
}

const runners = [
  spawnLoggedProcess(
    "proxy",
    commandName("pnpm"),
    ["--filter", "@porta/proxy", "dev"],
    path.join(logsDir, "proxy.log"),
  ),
  spawnLoggedProcess(
    "web",
    commandName("pnpm"),
    webArgs,
    path.join(logsDir, "web.log"),
  ),
];

console.log("✓ Porta dev - tail logs/proxy.log and logs/web.log");

let shuttingDown = false;

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  await Promise.all(runners.map(({ child }) => terminateChild(child)));
  await Promise.all(runners.map(({ logStream }) => new Promise((resolve) => {
    logStream.end(resolve);
  })));
  process.exit(code);
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    void shutdown(0);
  });
}

const exits = runners.map(async ({ child }, index) => ({
  index,
  ...(await waitForExit(child)),
}));

const firstExit = await Promise.race(exits);
if (!shuttingDown) {
  const label = firstExit.index === 0 ? "proxy" : "web";
  const code = typeof firstExit.code === "number" ? firstExit.code : 1;
  console.error(`${label} exited early`);
  await shutdown(code);
}
