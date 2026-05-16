require("dotenv").config();

const hre = require("hardhat");
const { resolveAddress } = require("./deploymentUtils");
const { TASKS } = require("./taskConfig");

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx === process.argv.length - 1) {
    return null;
  }
  return process.argv[idx + 1];
}

function usage() {
  console.log("Usage:");
  console.log("  node scripts/fundTask.js --task <id> --amount <TASK>");
  console.log("  node scripts/fundTask.js --all --max-participants <n>");
  console.log("  node scripts/fundTask.js --all --max-participants <n> --dry-run");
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

  const taskIdArg = getArgValue("--task");
  const amountArg = getArgValue("--amount");
  const maxParticipantsArg =
    getArgValue("--max-participants") || process.env.MAX_PARTICIPANTS;
  const fundAll =
    process.argv.includes("--all") || process.env.FUND_ALL === "true";
  const dryRun = process.argv.includes("--dry-run");

  if (taskIdArg && amountArg) {
    const taskId = BigInt(taskIdArg);
    const amount = hre.ethers.parseUnits(amountArg, 18);
    if (dryRun) {
      console.log(`DRY RUN: fund task ${taskId} with ${amountArg} TASK`);
      return;
    }
    const tx = await platform.connect(admin).fundTask(taskId, amount);
    await tx.wait();
    console.log(`Funded task ${taskId} with ${amountArg} TASK`);
    return;
  }

  if (fundAll) {
    const maxParticipants = maxParticipantsArg
      ? Number(maxParticipantsArg)
      : 1;

    if (!maxParticipantsArg) {
      console.log(
        "--max-participants not set. Defaulting to 1 per task (safe mode)."
      );
    }

    for (let i = 0; i < TASKS.length; i += 1) {
      const task = TASKS[i];
      const taskId = BigInt(i + 1);
      const reward = hre.ethers.parseUnits(task.rewardCoins, 18);
      const total = reward * BigInt(maxParticipants);

      if (dryRun) {
        console.log(
          `DRY RUN: task ${taskId} -> ${task.rewardCoins} * ${maxParticipants} = ${
            task.rewardCoins * maxParticipants
          } TASK`
        );
        continue;
      }

      const tx = await platform.connect(admin).fundTask(taskId, total);
      await tx.wait();
      console.log(
        `Funded task ${taskId} with ${task.rewardCoins} * ${maxParticipants} TASK`
      );
    }
    return;
  }

  usage();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
