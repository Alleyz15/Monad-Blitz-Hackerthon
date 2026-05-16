const { expect } = require("chai");
const { ethers } = require("hardhat");

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

const ONE_TASK = ethers.parseUnits("1", 18);
const REWARD = ethers.parseUnits("30", 18); // 30 TASK like the essay task

/**
 * Build a verdict object matching the Solidity struct layout, plus a fresh
 * random nonce so each test can sign a unique verdict.
 */
function buildVerdict(overrides = {}) {
  return {
    taskId: 1,
    participant: ethers.ZeroAddress,
    score: 80,
    passed: true,
    verdictType: "ai_pass",
    timestamp: Math.floor(Date.now() / 1000),
    nonce: ethers.hexlify(ethers.randomBytes(32)),
    ...overrides,
  };
}

/**
 * Recreates `_verdictDigest` from the contract and signs it the same way the
 * Node backend will (personal_sign / EIP-191).
 */
async function signVerdict(signer, platform, verdict) {
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    [
      "uint256",
      "address",
      "uint256",
      "address",
      "uint256",
      "bool",
      "string",
      "uint256",
      "bytes32",
    ],
    [
      chainId,
      await platform.getAddress(),
      verdict.taskId,
      verdict.participant,
      verdict.score,
      verdict.passed,
      verdict.verdictType,
      verdict.timestamp,
      verdict.nonce,
    ]
  );
  const digest = ethers.keccak256(encoded);
  return signer.signMessage(ethers.getBytes(digest));
}

// -----------------------------------------------------------------------------
// Fixture
// -----------------------------------------------------------------------------

async function deployFixture() {
  const [admin, oracle, alice, bob, stranger] = await ethers.getSigners();

  const TaskCoin = await ethers.getContractFactory("TaskCoin");
  const taskCoin = await TaskCoin.deploy(admin.address);

  const TyesoNFT = await ethers.getContractFactory("TyesoNFT");
  const tyesoNft = await TyesoNFT.deploy(admin.address);

  const TyesoPlatform = await ethers.getContractFactory("TyesoPlatform");
  const platform = await TyesoPlatform.deploy(
    admin.address,
    oracle.address,
    await taskCoin.getAddress(),
    await tyesoNft.getAddress()
  );

  // Wire permissions
  await taskCoin.connect(admin).setPlatform(await platform.getAddress());
  await tyesoNft.connect(admin).setPlatform(await platform.getAddress());

  return { admin, oracle, alice, bob, stranger, taskCoin, tyesoNft, platform };
}

async function publishAndFundEssayTask(ctx) {
  const { admin, platform } = ctx;
  const contentHash = ethers.keccak256(
    ethers.toUtf8Bytes("essay-instructions+rubric+threshold65")
  );
  await platform
    .connect(admin)
    .publishTask(
      "Explain what a crypto wallet is",
      "essay",
      true,
      REWARD,
      true,
      0, // no deadline
      contentHash,
      "Season 1",
      "Web3 Education"
    );
  // Fund escrow with enough for 3 participants
  await platform.connect(admin).fundTask(1, REWARD * 3n);
  return 1; // taskId
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe("TyesoPlatform", function () {
  describe("deployment + wiring", function () {
    it("sets admin, oracle, and links token contracts", async function () {
      const ctx = await deployFixture();
      expect(await ctx.platform.owner()).to.equal(ctx.admin.address);
      expect(await ctx.platform.oracle()).to.equal(ctx.oracle.address);
      expect(await ctx.taskCoin.platform()).to.equal(
        await ctx.platform.getAddress()
      );
      expect(await ctx.tyesoNft.platform()).to.equal(
        await ctx.platform.getAddress()
      );
    });

    it("admin can rotate oracle", async function () {
      const ctx = await deployFixture();
      await expect(ctx.platform.connect(ctx.admin).setOracle(ctx.bob.address))
        .to.emit(ctx.platform, "OracleSet")
        .withArgs(ctx.bob.address);
      expect(await ctx.platform.oracle()).to.equal(ctx.bob.address);
    });

    it("non-admin cannot rotate oracle", async function () {
      const ctx = await deployFixture();
      await expect(
        ctx.platform.connect(ctx.alice).setOracle(ctx.bob.address)
      ).to.be.revertedWithCustomError(ctx.platform, "OwnableUnauthorizedAccount");
    });
  });

  describe("task lifecycle", function () {
    it("admin can publish a task and read it back", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      const t = await ctx.platform.getTask(taskId);
      expect(t.title).to.equal("Explain what a crypto wallet is");
      expect(t.requiresAI).to.equal(true);
      expect(t.rewardCoins).to.equal(REWARD);
      expect(t.rewardNFT).to.equal(true);
      expect(t.active).to.equal(true);
    });

    it("non-admin cannot publish", async function () {
      const ctx = await deployFixture();
      const contentHash = ethers.ZeroHash;
      await expect(
        ctx.platform
          .connect(ctx.alice)
          .publishTask("x", "quiz", false, REWARD, true, 0, contentHash, "S1", "T")
      ).to.be.revertedWithCustomError(ctx.platform, "OwnableUnauthorizedAccount");
    });

    it("fundTask increases escrow and mints into the platform", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      expect(await ctx.platform.taskEscrowRemaining(taskId)).to.equal(
        REWARD * 3n
      );
      expect(await ctx.taskCoin.balanceOf(await ctx.platform.getAddress())).to.equal(
        REWARD * 3n
      );
    });

    it("pauseTask flips active flag", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      await ctx.platform.connect(ctx.admin).pauseTask(taskId);
      const t = await ctx.platform.getTask(taskId);
      expect(t.active).to.equal(false);
    });
  });

  describe("oracle-signed verdict (pass path)", function () {
    it("pays out TASK and mints NFT on pass", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      const verdict = buildVerdict({
        taskId,
        participant: ctx.alice.address,
        score: 78,
        passed: true,
        verdictType: "ai_pass",
      });
      const sig = await signVerdict(ctx.oracle, ctx.platform, verdict);

      const before = await ctx.taskCoin.balanceOf(ctx.alice.address);
      await expect(ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig))
        .to.emit(ctx.platform, "SubmissionVerified")
        .and.to.emit(ctx.platform, "RewardReleased");

      expect(await ctx.taskCoin.balanceOf(ctx.alice.address)).to.equal(
        before + REWARD
      );
      expect(await ctx.tyesoNft.balanceOf(ctx.alice.address)).to.equal(1n);
      expect(await ctx.tyesoNft.hasClaimed(taskId, ctx.alice.address)).to.equal(
        true
      );

      const t = await ctx.platform.getTask(taskId);
      expect(t.totalSubmissions).to.equal(1n);
      expect(t.totalPassed).to.equal(1n);
      expect(await ctx.platform.taskEscrowRemaining(taskId)).to.equal(
        REWARD * 2n
      );
    });

    it("rejects a verdict signed by the wrong wallet", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      const verdict = buildVerdict({
        taskId,
        participant: ctx.alice.address,
      });
      const sig = await signVerdict(ctx.stranger, ctx.platform, verdict);
      await expect(
        ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig)
      ).to.be.revertedWith("bad oracle signature");
    });

    it("rejects nonce reuse", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      const verdict = buildVerdict({
        taskId,
        participant: ctx.alice.address,
      });
      const sig = await signVerdict(ctx.oracle, ctx.platform, verdict);
      await ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig);
      // replay
      await expect(
        ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig)
      ).to.be.revertedWith("nonce used");
    });

    it("rejects double-pay for the same wallet on same task", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      const v1 = buildVerdict({ taskId, participant: ctx.alice.address });
      const sig1 = await signVerdict(ctx.oracle, ctx.platform, v1);
      await ctx.platform.connect(ctx.stranger).submitVerdict(v1, sig1);

      const v2 = buildVerdict({
        taskId,
        participant: ctx.alice.address,
        nonce: ethers.hexlify(ethers.randomBytes(32)),
      });
      const sig2 = await signVerdict(ctx.oracle, ctx.platform, v2);
      await expect(
        ctx.platform.connect(ctx.stranger).submitVerdict(v2, sig2)
      ).to.be.revertedWith("already paid");
    });
  });

  describe("oracle-signed verdict (fail path)", function () {
    it("FAIL verdict records submission but pays nothing", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      const verdict = buildVerdict({
        taskId,
        participant: ctx.alice.address,
        score: 38,
        passed: false,
        verdictType: "ai_fail",
      });
      const sig = await signVerdict(ctx.oracle, ctx.platform, verdict);
      await ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig);

      expect(await ctx.taskCoin.balanceOf(ctx.alice.address)).to.equal(0n);
      expect(await ctx.tyesoNft.balanceOf(ctx.alice.address)).to.equal(0n);

      const t = await ctx.platform.getTask(taskId);
      expect(t.totalSubmissions).to.equal(1n);
      expect(t.totalPassed).to.equal(0n);
      expect(await ctx.platform.taskEscrowRemaining(taskId)).to.equal(
        REWARD * 3n
      );
    });

    it("after a FAIL the same participant can still pass on a re-sub", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      const vFail = buildVerdict({
        taskId,
        participant: ctx.alice.address,
        score: 30,
        passed: false,
        verdictType: "ai_fail",
      });
      const sigFail = await signVerdict(ctx.oracle, ctx.platform, vFail);
      await ctx.platform.connect(ctx.stranger).submitVerdict(vFail, sigFail);

      const vPass = buildVerdict({
        taskId,
        participant: ctx.alice.address,
        score: 75,
        passed: true,
        verdictType: "ai_pass",
        nonce: ethers.hexlify(ethers.randomBytes(32)),
      });
      const sigPass = await signVerdict(ctx.oracle, ctx.platform, vPass);
      await ctx.platform.connect(ctx.stranger).submitVerdict(vPass, sigPass);

      expect(await ctx.taskCoin.balanceOf(ctx.alice.address)).to.equal(REWARD);
      expect(await ctx.tyesoNft.balanceOf(ctx.alice.address)).to.equal(1n);
    });
  });

  describe("admin override", function () {
    it("admin can accept a borderline submission and trigger payout", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      await expect(
        ctx.platform
          .connect(ctx.admin)
          .adminOverride(taskId, ctx.bob.address, true, "AI was too strict")
      )
        .to.emit(ctx.platform, "AdminOverride")
        .withArgs(taskId, ctx.bob.address, true, "AI was too strict");

      expect(await ctx.taskCoin.balanceOf(ctx.bob.address)).to.equal(REWARD);
      expect(await ctx.tyesoNft.balanceOf(ctx.bob.address)).to.equal(1n);
    });

    it("admin can reject a submission with reason", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);

      await ctx.platform
        .connect(ctx.admin)
        .adminOverride(taskId, ctx.bob.address, false, "plagiarised");

      expect(await ctx.taskCoin.balanceOf(ctx.bob.address)).to.equal(0n);
      expect(await ctx.tyesoNft.balanceOf(ctx.bob.address)).to.equal(0n);
    });

    it("non-admin cannot call adminOverride", async function () {
      const ctx = await deployFixture();
      const taskId = await publishAndFundEssayTask(ctx);
      await expect(
        ctx.platform
          .connect(ctx.alice)
          .adminOverride(taskId, ctx.bob.address, true, "nope")
      ).to.be.revertedWithCustomError(ctx.platform, "OwnableUnauthorizedAccount");
    });
  });

  describe("deadline + reclaim", function () {
    it("rejects verdicts after deadline", async function () {
      const ctx = await deployFixture();
      const contentHash = ethers.ZeroHash;
      const now = await ethers.provider.getBlock("latest").then((b) => b.timestamp);
      await ctx.platform
        .connect(ctx.admin)
        .publishTask("Quick", "quiz", false, REWARD, true, now + 10, contentHash, "S1", "T");
      await ctx.platform.connect(ctx.admin).fundTask(1, REWARD);

      // jump past deadline
      await ethers.provider.send("evm_increaseTime", [30]);
      await ethers.provider.send("evm_mine", []);

      const verdict = buildVerdict({ taskId: 1, participant: ctx.alice.address });
      const sig = await signVerdict(ctx.oracle, ctx.platform, verdict);
      await expect(
        ctx.platform.connect(ctx.stranger).submitVerdict(verdict, sig)
      ).to.be.revertedWith("task expired");
    });

    it("admin can reclaim expired escrow", async function () {
      const ctx = await deployFixture();
      const contentHash = ethers.ZeroHash;
      const now = await ethers.provider.getBlock("latest").then((b) => b.timestamp);
      await ctx.platform
        .connect(ctx.admin)
        .publishTask("Quick", "quiz", false, REWARD, true, now + 5, contentHash, "S1", "T");
      await ctx.platform.connect(ctx.admin).fundTask(1, REWARD * 2n);

      await ethers.provider.send("evm_increaseTime", [20]);
      await ethers.provider.send("evm_mine", []);

      const before = await ctx.taskCoin.balanceOf(ctx.admin.address);
      await ctx.platform.connect(ctx.admin).reclaimExpired(1);
      const after = await ctx.taskCoin.balanceOf(ctx.admin.address);
      expect(after - before).to.equal(REWARD * 2n);
      expect(await ctx.platform.taskEscrowRemaining(1)).to.equal(0n);
    });
  });

  describe("escrow accounting", function () {
    it("reverts if escrow is exhausted", async function () {
      const ctx = await deployFixture();
      // Fund only one slot
      const contentHash = ethers.ZeroHash;
      await ctx.platform
        .connect(ctx.admin)
        .publishTask("Tiny", "quiz", false, REWARD, true, 0, contentHash, "S1", "T");
      await ctx.platform.connect(ctx.admin).fundTask(1, REWARD); // exactly one payout

      const v1 = buildVerdict({ taskId: 1, participant: ctx.alice.address });
      const sig1 = await signVerdict(ctx.oracle, ctx.platform, v1);
      await ctx.platform.connect(ctx.stranger).submitVerdict(v1, sig1);

      const v2 = buildVerdict({
        taskId: 1,
        participant: ctx.bob.address,
        nonce: ethers.hexlify(ethers.randomBytes(32)),
      });
      const sig2 = await signVerdict(ctx.oracle, ctx.platform, v2);
      await expect(
        ctx.platform.connect(ctx.stranger).submitVerdict(v2, sig2)
      ).to.be.revertedWith("escrow insufficient");
    });
  });
});
