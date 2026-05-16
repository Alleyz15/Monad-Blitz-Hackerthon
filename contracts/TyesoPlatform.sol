// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

import {TaskCoin} from "./TaskCoin.sol";
import {TyesoNFT} from "./TyesoNFT.sol";

/**
 * @title TyesoPlatform
 * @notice The single source of truth for the Tyeso education platform.
 *
 * Roles:
 *   - admin   (owner): publishes tasks, funds escrow, performs manual
 *                      overrides on borderline AI submissions.
 *   - oracle:          off-chain backend wallet that signs verdicts after
 *                      auto-verification or Gemini scoring. Distinct from
 *                      admin so a leaked oracle key cannot drain treasury.
 *
 * The contract owns:
 *   - The task registry (`tasks` mapping)
 *   - Per-task escrow accounting (`taskEscrowRemaining`)
 *   - Anti-double-claim state (`hasPaid`)
 *   - Verdict signing nonce tracking (replay protection)
 *
 * It calls into TaskCoin (mint reward) and TyesoNFT (mint badge) atomically
 * when a verdict passes.
 */
contract TyesoPlatform is Ownable {
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ------------------------------------------------------------------
    // Storage
    // ------------------------------------------------------------------

    struct Task {
        uint256 taskId;
        string title;
        string submissionType; // "survey" | "quiz" | "essay" | "report" | "assignment"
        bool requiresAI;
        uint256 rewardCoins; // TASK (in wei units, i.e. 18 decimals)
        bool rewardNFT;
        uint256 deadline; // unix seconds; 0 = no deadline
        bytes32 contentHash; // keccak256 of instructions+rubric+answer key
        bool active;
        uint256 totalSubmissions;
        uint256 totalPassed;
        string season;
        string theme;
    }

    /// @dev Verdict struct submitted (and signed) by the oracle.
    struct Verdict {
        uint256 taskId;
        address participant;
        uint256 score; // 0-100
        bool passed;
        string verdictType; // "auto" | "ai_pass" | "ai_fail" | "admin_accept" | "admin_reject"
        uint256 timestamp; // when the backend produced the verdict
        bytes32 nonce; // unique per verdict; prevents replay
    }

    TaskCoin public immutable taskCoin;
    TyesoNFT public immutable tyesoNft;

    address public oracle;

    mapping(uint256 => Task) public tasks;
    uint256 public taskCount;

    mapping(uint256 => uint256) public taskEscrowRemaining; // taskId => TASK still available
    mapping(uint256 => mapping(address => bool)) public hasPaid; // taskId => wallet => already paid
    mapping(bytes32 => bool) public usedNonces;

    // ------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------

    event OracleSet(address indexed oracle);

    event TaskPublished(
        uint256 indexed taskId,
        string title,
        bool requiresAI,
        uint256 rewardCoins,
        uint256 deadline
    );
    event TaskPaused(uint256 indexed taskId);
    event TaskFunded(uint256 indexed taskId, uint256 amount, uint256 newTotal);

    event SubmissionVerified(
        uint256 indexed taskId,
        address indexed participant,
        uint256 score,
        bool passed,
        string verdictType
    );
    event RewardReleased(
        uint256 indexed taskId,
        address indexed participant,
        uint256 coins,
        uint256 tokenId,
        bool nftMinted
    );
    event AdminOverride(
        uint256 indexed taskId,
        address indexed participant,
        bool accepted,
        string reason
    );

    // ------------------------------------------------------------------
    // Constructor
    // ------------------------------------------------------------------

    constructor(
        address admin,
        address _oracle,
        TaskCoin _taskCoin,
        TyesoNFT _tyesoNft
    ) Ownable(admin) {
        require(_oracle != address(0), "oracle=0");
        require(address(_taskCoin) != address(0), "taskCoin=0");
        require(address(_tyesoNft) != address(0), "tyesoNft=0");
        oracle = _oracle;
        taskCoin = _taskCoin;
        tyesoNft = _tyesoNft;
        emit OracleSet(_oracle);
    }

    // ------------------------------------------------------------------
    // Admin: oracle management
    // ------------------------------------------------------------------

    /**
     * @notice Rotate the oracle wallet. Useful if the key is suspected of leak.
     */
    function setOracle(address _oracle) external onlyOwner {
        require(_oracle != address(0), "oracle=0");
        oracle = _oracle;
        emit OracleSet(_oracle);
    }

    // ------------------------------------------------------------------
    // Admin: task lifecycle
    // ------------------------------------------------------------------

    /**
     * @notice Publish a task on-chain. The actual instructions and rubric live
     *         off-chain in the backend DB; `contentHash` is keccak256 over that
     *         content so any future tampering is detectable.
     */
    function publishTask(
        string calldata title,
        string calldata submissionType,
        bool requiresAI,
        uint256 rewardCoins,
        bool rewardNFT,
        uint256 deadline,
        bytes32 contentHash,
        string calldata season,
        string calldata theme
    ) external onlyOwner returns (uint256 taskId) {
        require(bytes(title).length > 0, "title required");
        require(rewardCoins > 0, "rewardCoins=0");

        taskId = ++taskCount;
        tasks[taskId] = Task({
            taskId: taskId,
            title: title,
            submissionType: submissionType,
            requiresAI: requiresAI,
            rewardCoins: rewardCoins,
            rewardNFT: rewardNFT,
            deadline: deadline,
            contentHash: contentHash,
            active: true,
            totalSubmissions: 0,
            totalPassed: 0,
            season: season,
            theme: theme
        });

        emit TaskPublished(taskId, title, requiresAI, rewardCoins, deadline);
    }

    function pauseTask(uint256 taskId) external onlyOwner {
        require(tasks[taskId].taskId != 0, "no such task");
        tasks[taskId].active = false;
        emit TaskPaused(taskId);
    }

    /**
     * @notice Fund a task's escrow. We mint TASK coins straight into the
     *         platform contract — this is an MVP shortcut. In production we'd
     *         transferFrom a treasury wallet that holds an existing balance.
     */
    function fundTask(uint256 taskId, uint256 amount) external onlyOwner {
        require(tasks[taskId].taskId != 0, "no such task");
        require(amount > 0, "amount=0");
        taskCoin.mint(address(this), amount);
        taskEscrowRemaining[taskId] += amount;
        emit TaskFunded(taskId, amount, taskEscrowRemaining[taskId]);
    }

    /**
     * @notice Sweep remaining escrow on an expired task back to the admin.
     */
    function reclaimExpired(uint256 taskId) external onlyOwner {
        Task storage t = tasks[taskId];
        require(t.taskId != 0, "no such task");
        require(t.deadline != 0 && block.timestamp > t.deadline, "not expired");
        uint256 remaining = taskEscrowRemaining[taskId];
        require(remaining > 0, "nothing to reclaim");
        taskEscrowRemaining[taskId] = 0;
        require(taskCoin.transfer(owner(), remaining), "transfer fail");
    }

    // ------------------------------------------------------------------
    // Verdict submission (oracle-signed)
    // ------------------------------------------------------------------

    /**
     * @notice Anyone can relay a verdict, but the signature must come from the
     *         configured oracle wallet. We use EIP-191 personal_sign because
     *         it's the format ethers.js produces with `wallet.signMessage`.
     */
    function submitVerdict(Verdict calldata v, bytes calldata signature)
        external
    {
        bytes32 digest = _verdictDigest(v);
        address signer = digest.toEthSignedMessageHash().recover(signature);
        require(signer == oracle, "bad oracle signature");
        require(!usedNonces[v.nonce], "nonce used");
        usedNonces[v.nonce] = true;

        _applyVerdict(v);
    }

    /**
     * @notice Admin manually accepts or rejects a borderline submission.
     *         Goes through the same payout path as oracle verdicts so the
     *         double-pay guard and accounting stay consistent.
     */
    function adminOverride(
        uint256 taskId,
        address participant,
        bool accept,
        string calldata reason
    ) external onlyOwner {
        require(tasks[taskId].taskId != 0, "no such task");

        Verdict memory v = Verdict({
            taskId: taskId,
            participant: participant,
            score: accept ? 100 : 0,
            passed: accept,
            verdictType: accept ? "admin_accept" : "admin_reject",
            timestamp: block.timestamp,
            nonce: keccak256(
                abi.encodePacked(
                    "admin",
                    taskId,
                    participant,
                    block.timestamp,
                    block.number
                )
            )
        });
        require(!usedNonces[v.nonce], "nonce used");
        usedNonces[v.nonce] = true;

        emit AdminOverride(taskId, participant, accept, reason);
        _applyVerdict(v);
    }

    // ------------------------------------------------------------------
    // Internal: payout
    // ------------------------------------------------------------------

    function _applyVerdict(Verdict memory v) internal {
        Task storage t = tasks[v.taskId];
        require(t.taskId != 0, "no such task");
        require(t.active, "task inactive");
        require(t.deadline == 0 || block.timestamp <= t.deadline, "task expired");
        require(!hasPaid[v.taskId][v.participant], "already paid");

        t.totalSubmissions += 1;

        emit SubmissionVerified(
            v.taskId,
            v.participant,
            v.score,
            v.passed,
            v.verdictType
        );

        if (!v.passed) {
            return; // FAIL path — no payout, no NFT, but submission counted
        }

        require(
            taskEscrowRemaining[v.taskId] >= t.rewardCoins,
            "escrow insufficient"
        );

        hasPaid[v.taskId][v.participant] = true;
        taskEscrowRemaining[v.taskId] -= t.rewardCoins;
        t.totalPassed += 1;

        require(
            taskCoin.transfer(v.participant, t.rewardCoins),
            "TASK transfer fail"
        );

        uint256 mintedTokenId = 0;
        if (t.rewardNFT) {
            mintedTokenId = tyesoNft.mintBadge(
                v.participant,
                TyesoNFT.BadgeMetadata({
                    taskTitle: t.title,
                    season: t.season,
                    theme: t.theme,
                    taskId: t.taskId,
                    score: v.score,
                    completedAt: block.timestamp
                })
            );
        }

        emit RewardReleased(
            v.taskId,
            v.participant,
            t.rewardCoins,
            mintedTokenId,
            t.rewardNFT
        );
    }

    // ------------------------------------------------------------------
    // Internal: verdict signing digest
    // ------------------------------------------------------------------

    /**
     * @notice The exact preimage that the oracle signs off-chain.
     *         Backend must build the same bytes via abi.encode in ethers.js.
     */
    function _verdictDigest(Verdict calldata v)
        internal
        view
        returns (bytes32)
    {
        return
            keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    v.taskId,
                    v.participant,
                    v.score,
                    v.passed,
                    v.verdictType,
                    v.timestamp,
                    v.nonce
                )
            );
    }

    /// @notice External helper so the backend can sanity-check its digest.
    function verdictDigest(Verdict calldata v) external view returns (bytes32) {
        return _verdictDigest(v);
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    function getTask(uint256 taskId) external view returns (Task memory) {
        return tasks[taskId];
    }
}
