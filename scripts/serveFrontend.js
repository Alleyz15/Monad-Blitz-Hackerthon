const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.FRONTEND_PORT || process.argv[2] || 3000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .reduce((values, line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        return values;
      }

      const index = trimmed.indexOf("=");
      const key = trimmed.slice(0, index).trim();
      const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
      values[key] = value;
      return values;
    }, {});
}

function frontendEnv() {
  const rootEnv = parseEnvFile(path.join(ROOT, ".env"));
  const localEnv = parseEnvFile(path.join(ROOT, "frontend", ".env.local"));
  const env = { ...rootEnv, ...localEnv };

  return {
    network: env.NEXT_PUBLIC_NETWORK || "",
    taskCoin: env.NEXT_PUBLIC_TASK_COIN_ADDRESS || env.TASK_COIN_ADDRESS || "",
    tyesoNft: env.NEXT_PUBLIC_TYESO_NFT_ADDRESS || env.TYESO_NFT_ADDRESS || "",
    tyesoPlatform:
      env.NEXT_PUBLIC_TYESO_PLATFORM_ADDRESS || env.TYESO_PLATFORM_ADDRESS || "",
  };
}

function resolveRequest(urlPath) {
  const requestPath = decodeURIComponent(urlPath.split("?")[0]);
  if (requestPath === "/" || requestPath === "") {
    return path.join(ROOT, "frontend", "index.html");
  }

  const safePath = path
    .normalize(requestPath)
    .replace(/^[/\\]+/, "")
    .replace(/^(\.\.[/\\])+/, "");

  return path.join(ROOT, safePath);
}

const server = http.createServer((req, res) => {
  if (!["GET", "HEAD"].includes(req.method)) {
    send(res, 405, "Method not allowed");
    return;
  }

  if ((req.url || "").split("?")[0] === "/frontend-env.json") {
    send(res, 200, JSON.stringify(frontendEnv(), null, 2), MIME[".json"]);
    return;
  }

  const filePath = resolveRequest(req.url || "/");
  if (!filePath.startsWith(ROOT)) {
    send(res, 403, "Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, 404, "Not found");
      return;
    }

    const type = MIME[path.extname(filePath)] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Tyeso frontend: http://127.0.0.1:${PORT}`);
});
