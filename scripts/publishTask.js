require("dotenv").config();

const hre = require("hardhat");
const { resolveAddress } = require("./deploymentUtils");
const { TASKS, buildTaskParams } = require("./taskConfig");

function parseTaskPublished(receipt, platform) {
  for (const log of receipt.logs) {
    try {
      const parsed = platform.interface.parseLog(log);
      if (parsed && parsed.name === "TaskPublished") {
        return parsed.args.taskId;
      }
    } catch (_) {
      // Ignore unrelated logs
    }
  }
  return null;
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

  const [admin] = await hre.ethers.getSigners();
  const platform = await hre.ethers.getContractAt(
    "TyesoPlatform",
    platformAddress
  );

  const force = process.argv.includes("--force");
  const existing = await platform.taskCount();
  if (existing > 0n && !force) {
    console.log(
      `Tasks already exist (${existing}). Use --force to publish anyway.`
    );
    return;
  }

  for (const task of TASKS) {
    const params = buildTaskParams(task);
    const tx = await platform
      .connect(admin)
      .publishTask(
        params.title,
        params.submissionType,
        params.requiresAI,
        params.rewardCoins,
        params.rewardNFT,
        params.deadline,
        params.contentHash,
        params.season,
        params.theme
      );

    const receipt = await tx.wait();
    const taskId = parseTaskPublished(receipt, platform);
    const idLabel = taskId ? taskId.toString() : "(unknown)";
    console.log(`Published task ${idLabel}: ${task.title}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
