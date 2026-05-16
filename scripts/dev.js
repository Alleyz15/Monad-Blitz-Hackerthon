const { spawn } = require("child_process");
const path = require("path");

const ROOT = path.join(__dirname, "..");

const processes = [
  {
    name: "backend",
    command: process.execPath,
    args: ["backend/server.js", "4000"],
  },
  {
    name: "frontend",
    command: process.execPath,
    args: ["scripts/serveFrontend.js", "3001"],
  },
];

const children = processes.map((proc) => {
  const child = spawn(proc.command, proc.args, {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  child.stdout.on("data", (data) => {
    process.stdout.write(`[${proc.name}] ${data}`);
  });

  child.stderr.on("data", (data) => {
    process.stderr.write(`[${proc.name}] ${data}`);
  });

  child.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      process.stderr.write(`[${proc.name}] exited with code ${code}\n`);
    }
  });

  return child;
});

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
}

process.on("SIGINT", () => {
  shutdown();
  process.exit(0);
});

process.on("SIGTERM", () => {
  shutdown();
  process.exit(0);
});
