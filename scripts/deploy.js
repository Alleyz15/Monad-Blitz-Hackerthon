require("dotenv").config();

const hre = require("hardhat");
const { saveDeployment } = require("./deploymentUtils");

async function main() {
  const networkName = hre.network.name;
  const network = await hre.ethers.provider.getNetwork();
  const [deployer, fallbackOracle] = await hre.ethers.getSigners();

  let oracleAddress = process.env.ORACLE_ADDRESS;
  if (!oracleAddress) {
    if (networkName === "hardhat" || networkName === "localhost") {
      oracleAddress = fallbackOracle.address;
      console.log(
        `ORACLE_ADDRESS not set. Using local signer[1]: ${oracleAddress}`
      );
    } else {
      throw new Error("Missing ORACLE_ADDRESS in .env");
    }
  }

  if (!hre.ethers.isAddress(oracleAddress)) {
    throw new Error("ORACLE_ADDRESS must be a valid 0x wallet address");
  }

  if (deployer.address.toLowerCase() === oracleAddress.toLowerCase()) {
    throw new Error(
      "Admin deployer and ORACLE_ADDRESS must be different wallets. Use PRIVATE_KEY for the admin wallet and ORACLE_ADDRESS for a separate oracle wallet."
    );
  }

  const deployerBalance = await hre.ethers.provider.getBalance(
    deployer.address
  );
  if (deployerBalance === 0n) {
    throw new Error(
      `${deployer.address} has 0 native tokens on ${networkName}. Fund this admin wallet with testnet MON before deploying.`
    );
  }

  console.log(`Deploying contracts to ${networkName}...`);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Oracle:   ${oracleAddress}`);

  const TaskCoin = await hre.ethers.getContractFactory("TaskCoin");
  const taskCoin = await TaskCoin.deploy(deployer.address);
  await taskCoin.waitForDeployment();

  const TyesoNFT = await hre.ethers.getContractFactory("TyesoNFT");
  const tyesoNft = await TyesoNFT.deploy(deployer.address);
  await tyesoNft.waitForDeployment();

  const TyesoPlatform = await hre.ethers.getContractFactory("TyesoPlatform");
  const tyesoPlatform = await TyesoPlatform.deploy(
    deployer.address,
    oracleAddress,
    await taskCoin.getAddress(),
    await tyesoNft.getAddress()
  );
  await tyesoPlatform.waitForDeployment();

  const tx1 = await taskCoin.setPlatform(await tyesoPlatform.getAddress());
  await tx1.wait();

  const tx2 = await tyesoNft.setPlatform(await tyesoPlatform.getAddress());
  await tx2.wait();

  const deployment = {
    network: networkName,
    chainId: Number(network.chainId),
    deployer: deployer.address,
    oracle: oracleAddress,
    taskCoin: await taskCoin.getAddress(),
    tyesoNft: await tyesoNft.getAddress(),
    tyesoPlatform: await tyesoPlatform.getAddress(),
  };

  const filePath = saveDeployment(networkName, deployment);

  console.log("\nDeployed addresses:");
  console.log(`TaskCoin:     ${deployment.taskCoin}`);
  console.log(`TyesoNFT:     ${deployment.tyesoNft}`);
  console.log(`TyesoPlatform:${deployment.tyesoPlatform}`);
  console.log(`Saved to:     ${filePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
