const fs = require("fs");
const path = require("path");

function deploymentsDir() {
  return path.join(__dirname, "..", "deployments");
}

function deploymentPath(networkName) {
  return path.join(deploymentsDir(), `${networkName}.json`);
}

function loadDeployment(networkName) {
  const filePath = deploymentPath(networkName);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const raw = fs.readFileSync(filePath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${filePath}`);
  }
}

function saveDeployment(networkName, data) {
  const dir = deploymentsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const existing = loadDeployment(networkName) || {};
  const merged = {
    ...existing,
    ...data,
    updatedAt: new Date().toISOString(),
  };

  const filePath = deploymentPath(networkName);
  fs.writeFileSync(filePath, JSON.stringify(merged, null, 2));
  return filePath;
}

function resolveAddress(envKey, networkName, deploymentKey) {
  const fromEnv = process.env[envKey];
  if (fromEnv) {
    return fromEnv;
  }

  const deployment = loadDeployment(networkName);
  if (deployment && deployment[deploymentKey]) {
    return deployment[deploymentKey];
  }

  return null;
}

module.exports = {
  loadDeployment,
  saveDeployment,
  resolveAddress,
};
