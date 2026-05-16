require("dotenv").config();

const hre = require("hardhat");
const { resolveAddress } = require("./deploymentUtils");

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx === process.argv.length - 1) {
    return null;
  }
  return process.argv[idx + 1];
}

function usage() {
  console.log("Usage:");
  console.log(
    "  node scripts/adminOverride.js --task <id> --participant <0x...> --accept --reason <text>"
  );
  console.log(
    "  node scripts/adminOverride.js --task <id> --participant <0x...> --reject --reason <text>"
  );
}

async function main() {
  const networkName = hre.network.name;
  const platformAddress = resolveAddress(
    "TYESO_PLATFORM_ADDRESS",
    networkName,
    "tyesoPlatform"
  );

  if (!platformAddress) {
    throw new Error(
      "Missing TYESO_PLATFORM_ADDRESS or deployments/<network>.json"
    );
  }

  const taskIdArg = getArgValue("--task");
  const participant = getArgValue("--participant");
  const reason = getArgValue("--reason");
  const accept = process.argv.includes("--accept");
  const reject = process.argv.includes("--reject");

  if (!taskIdArg || !participant || !reason || accept === reject) {
    usage();
    return;
  }

  const [admin] = await hre.ethers.getSigners();
  const platform = await hre.ethers.getContractAt(
    "TyesoPlatform",
    platformAddress
  );

  const taskId = BigInt(taskIdArg);
  const tx = await platform
    .connect(admin)
    .adminOverride(taskId, participant, accept, reason);
  await tx.wait();

  const action = accept ? "accepted" : "rejected";
  console.log(`Admin override ${action} for task ${taskId}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
