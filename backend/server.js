require("dotenv").config({ override: true });

const http = require("http");
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
const { verifyTaskWithGemini } = require("./taskVerifier");

const PORT = Number(process.env.BACKEND_PORT || process.argv[2] || 4000);
const NETWORK = process.env.BACKEND_NETWORK || process.env.NEXT_PUBLIC_NETWORK || "monadTestnet";
const ROOT = path.join(__dirname, "..");

const PLATFORM_ABI = [
  "function oracle() view returns (address)",
  "function verdictDigest((uint256 taskId,address participant,uint256 score,bool passed,string verdictType,uint256 timestamp,bytes32 nonce)) view returns (bytes32)",
];

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "http://127.0.0.1:3001",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error("Invalid JSON body"));
      }
    });
  });
}

function loadDeployment(networkName) {
  const filePath = path.join(ROOT, "deployments", `${networkName}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing deployments/${networkName}.json`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function getConfig() {
  const privateKey = process.env.ORACLE_PRIVATE_KEY;
  const normalizedPrivateKey = privateKey && privateKey.trim().startsWith("0x")
    ? privateKey.trim()
    : `0x${String(privateKey || "").trim()}`;
  if (normalizedPrivateKey.length !== 66) {
    throw new Error("Set ORACLE_PRIVATE_KEY in .env to the oracle wallet private key.");
  }

  const deployment = loadDeployment(NETWORK);
  const rpcUrl = process.env.MONAD_RPC_URL || "https://testnet-rpc.monad.xyz";
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const oracleWallet = new ethers.Wallet(normalizedPrivateKey, provider);
  const platform = new ethers.Contract(deployment.tyesoPlatform, PLATFORM_ABI, provider);

  return {
    network: NETWORK,
    platformAddress: deployment.tyesoPlatform,
    oracleWallet,
    platform,
  };
}

async function buildSignedVerdict(body) {
  const { taskId, participant, answer } = body;
  if (!Number.isInteger(Number(taskId)) || Number(taskId) <= 0) {
    throw new Error("taskId must be a positive number");
  }
  if (!ethers.isAddress(participant)) {
    throw new Error("participant must be a valid 0x address");
  }

  const config = getConfig();
  const onchainOracle = await config.platform.oracle();
  if (onchainOracle.toLowerCase() !== config.oracleWallet.address.toLowerCase()) {
    throw new Error(
      `ORACLE_PRIVATE_KEY does not match on-chain oracle ${onchainOracle}`
    );
  }

  const result = await verifyTaskWithGemini(Number(taskId), answer);
  const verdict = {
    taskId: BigInt(taskId),
    participant,
    score: BigInt(result.score),
    passed: result.passed,
    verdictType: result.verdictType,
    timestamp: BigInt(Math.floor(Date.now() / 1000)),
    nonce: ethers.hexlify(ethers.randomBytes(32)),
  };

  const digest = await config.platform.verdictDigest(verdict);
  const signature = await config.oracleWallet.signMessage(ethers.getBytes(digest));

  return {
    network: config.network,
    platform: config.platformAddress,
    oracle: config.oracleWallet.address,
    verdict: {
      ...verdict,
      taskId: verdict.taskId.toString(),
      score: verdict.score.toString(),
      timestamp: verdict.timestamp.toString(),
    },
    signature,
    score: result.score,
    passed: result.passed,
    reason: result.reason,
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    send(res, 204, {});
    return;
  }

  if (req.method === "GET" && req.url === "/health") {
    try {
      const config = getConfig();
      send(res, 200, {
        ok: true,
        network: config.network,
        oracle: config.oracleWallet.address,
        platform: config.platformAddress,
      });
    } catch (err) {
      send(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && req.url === "/api/verdict") {
    try {
      const body = await readJson(req);
      const verdict = await buildSignedVerdict(body);
      send(res, 200, verdict);
    } catch (err) {
      send(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  send(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Tyeso backend oracle: http://127.0.0.1:${PORT}`);
});
