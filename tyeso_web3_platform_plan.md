# Tyeso — Web3 Education Task Platform
## Complete Project Plan · Monad Testnet

---

## Table of contents

1. [Project overview](#1-project-overview)
2. [Problem statement](#2-problem-statement)
3. [Platform concept](#3-platform-concept)
4. [System architecture](#4-system-architecture)
5. [Smart contract design](#5-smart-contract-design)
6. [Task types and verification](#6-task-types-and-verification)
7. [AI verifier design](#7-ai-verifier-design)
8. [Reward system](#8-reward-system)
9. [Participant website features](#9-participant-website-features)
10. [Admin dashboard features](#10-admin-dashboard-features)
11. [Tech stack](#11-tech-stack)
12. [Future roadmap](#12-future-roadmap)

---

## 1. Project overview

| Field | Detail |
|---|---|
| **Company** | Tyeso |
| **Industry** | Education |
| **Platform type** | Web3 education task and reward platform |
| **Blockchain** | Monad testnet |
| **Primary goal** | Web3 product / portfolio showcase |
| **Season 1 theme** | Web3 Education — smart contracts and wallets |
| **Reward types** | NFT badge + TASK coin |
| **Verification** | Non-AI (auto) for surveys and quizzes · AI-powered for essays, reports, and assignments |
| **AI model** | Google Gemini 2.5 Flash |

### What Tyeso builds

Tyeso is an education company that runs a Web3-native task platform. The company publishes themed educational tasks — surveys, quizzes, short essays, reports, and assignments. Participants connect their crypto wallet, complete tasks, and receive on-chain rewards (NFT badges and TASK coins) when their submission is verified.

Two verification paths exist depending on the task. Simple structured tasks (survey, quiz) are verified automatically with no AI. Open-ended tasks that require quality judgement (essay, report, assignment) are verified by Gemini 2.5 Flash. In both cases the smart contract on Monad handles all reward issuance — no manual processing, no trust required.

---

## 2. Problem statement

### The gap in education platforms today

Traditional online education platforms (Google Classroom, Coursera, Udemy) have three structural problems:

1. **No ownership** — Students complete work and earn certificates that live on a centralised server. If the platform shuts down or bans the account, all proof of achievement is gone.
2. **No real reward** — Certificates have no tradeable or verifiable on-chain value. There is no tangible incentive beyond a PDF.
3. **Manual verification bottleneck** — Grading relies on human teachers or rigid auto-marking. Neither scales well, and neither is transparent to the student.

### How Tyeso solves this

| Problem | Tyeso solution |
|---|---|
| No ownership | NFT badges minted directly to participant wallet — permanent, portable, cannot be revoked |
| No real reward | TASK coins paid out on-chain — spendable, tradeable, verifiable by anyone |
| Slow verification | Auto-verification for structured tasks · AI verification for open-ended tasks |
| Opaque grading | Every verdict and payout recorded on Monad — fully auditable |
| Payment delays | Smart contract pays in seconds — no bank, no human approval needed |

### Why this specifically needs Web3

- The reward is **locked in escrow on-chain** before participants start — they can verify the prize is real before spending effort
- Every verdict and payout are **on-chain records** — Tyeso cannot quietly change scores or withhold payments after the fact
- Participant achievement (NFT collection) is **self-sovereign** — students own their proof of completion forever, independent of Tyeso's existence
- **Permissionless access** — any student with a wallet can participate regardless of country or bank account

---

## 3. Platform concept

### How it works in one flow

```
Tyeso sets season theme
        |
Tyeso publishes tasks (non-AI + AI tasks)
        |
Participant connects wallet → views tasks → submits work
        |
        |--- Non-AI task (survey / quiz)
        |         |
        |     Auto-verification (answer matching)
        |         |
        |--- AI task (essay / report / assignment)
                  |
              Gemini 2.5 Flash scores against rubric
                  |
              Score >= threshold -----> AUTO PASS
              Score <  threshold -----> Admin review queue
                                              |
                                    Admin accepts --> PASS
                                    Admin rejects --> FAIL
        |
PASS: Smart contract mints NFT + sends TASK coins instantly
FAIL: Participant receives feedback explaining why
```

### Roles

| Role | Who | What they can do |
|---|---|---|
| **Admin** | Tyeso team | Set season theme, create tasks, define rubric, fund escrow, accept or reject borderline AI submissions |
| **Participant** | Any student | Connect wallet, view tasks, submit work, receive rewards, view NFT collection |
| **AI verifier** | Gemini 2.5 Flash (off-chain) | Score open-ended submissions against rubric, return structured verdict |
| **Smart contract** | Monad blockchain | Hold escrow, verify oracle signature, mint NFT, transfer coins, enforce deadlines |

### Season model

Tyeso runs the platform in seasons. Each season has:
- One overarching educational theme
- Multiple tasks under that theme, each either non-AI or AI verified
- A start and end date enforced on-chain
- A reward pool deposited by Tyeso at season launch

---

## 4. System architecture

```
+----------------------------------------------------------+
|                    TYESO ADMIN PANEL                     |
|  Set theme  ·  Create tasks  ·  Fund escrow  ·  Review   |
+------------------------+---------------------------------+
                         | publishTask() + deposit()
                         v
+----------------------------------------------------------+
|             SMART CONTRACT (Monad testnet)               |
|  TaskRegistry · EscrowVault · TyesoNFT · TaskCoin        |
+------+-----------------------------------+---------------+
       | submitWork(taskId, proofHash)     | releaseReward()
       v                                  v
+--------------+               +------------------------+
|  PARTICIPANT |               |   PARTICIPANT WALLET   |
|  Website UI  |               |   NFT badge + coins    |
+------+-------+               +------------------------+
       |
       | submission content
       v
+----------------------------------------------------------+
|                  TYESO BACKEND (Node.js)                 |
|                                                          |
|  Non-AI path:               AI path:                     |
|  Answer matching            Gemini 2.5 Flash API         |
|  --> instant verdict        --> JSON score + reason      |
|                             --> score >= threshold:      |
|                                 auto pass                |
|                             --> score <  threshold:      |
|                                 admin review queue       |
+----------------------------------------------------------+
```

### Data flow — non-AI task (survey / quiz)

1. Participant submits answers via the website
2. Backend compares answers to the stored answer key
3. Score calculated instantly — pass or fail determined
4. Backend signs verdict with oracle private key
5. Backend calls `submitVerdict()` on the smart contract
6. Contract verifies signature and releases reward if passed

### Data flow — AI task (essay / report / assignment)

1. Participant submits written work via the website
2. Backend sends the submission to Gemini 2.5 Flash with the task rubric as context
3. Gemini returns a structured JSON verdict with per-criterion scores and a reason
4. If score >= threshold: backend signs and submits verdict on-chain, reward released automatically
5. If score < threshold: submission enters the admin review queue — no automatic rejection
6. Admin reviews the submission and AI reasoning, then accepts or rejects
7. Admin decision is signed and submitted on-chain — reward released on accept, rejected on deny

---

## 5. Smart contract design

### Contracts needed (Solidity · Monad testnet)

#### 5.1 TaskRegistry.sol

Stores all task metadata on-chain. Every task published by Tyeso is permanently recorded here.

```solidity
struct Task {
    uint256 taskId;
    string title;
    string submissionType;   // "survey" | "quiz" | "essay" | "report" | "assignment"
    bool requiresAI;         // false = auto-verified, true = Gemini + possible admin review
    uint256 rewardCoins;     // TASK coins per passing submission
    bool rewardNFT;          // true = mint NFT badge on pass
    uint256 deadline;        // Unix timestamp
    bool active;
    uint256 totalSubmissions;
    uint256 totalPassed;
}

mapping(uint256 => Task) public tasks;
uint256 public taskCount;

function publishTask(...) external onlyAdmin
function pauseTask(uint256 taskId) external onlyAdmin
function getTask(uint256 taskId) external view returns (Task memory)
```

#### 5.2 EscrowVault.sol

Holds all reward funds. Funds cannot move except via a verified oracle call or an admin override call.

```solidity
mapping(uint256 => uint256) public taskEscrow;  // taskId => locked TASK coins
address public admin;
address public oracle;

function deposit(uint256 taskId, uint256 amount) external onlyAdmin
function releasePayout(uint256 taskId, address participant, uint256 amount)
    external onlyOracle
function adminOverridePayout(uint256 taskId, address participant, uint256 amount)
    external onlyAdmin   // used when admin manually accepts a borderline submission
function reclaimExpired(uint256 taskId) external onlyAdmin
```

#### 5.3 TyesoNFT.sol (ERC-721)

Mints a unique NFT badge per task completion. Stores achievement metadata permanently on-chain.

```solidity
struct BadgeMetadata {
    string taskTitle;
    string season;
    string theme;
    uint256 score;        // AI score at time of minting (0 for non-AI tasks)
    uint256 completedAt;  // block timestamp
}

// Prevents double-claiming: taskId => wallet => already minted
mapping(uint256 => mapping(address => bool)) public hasClaimed;

function mint(address to, uint256 taskId, BadgeMetadata memory meta)
    external onlyOracleOrAdmin
```

#### 5.4 TaskCoin.sol (ERC-20)

TASK coin. Standard ERC-20. Only EscrowVault can call `mint()`.

#### 5.5 VerifierOracle.sol

The single trusted entry point for all verdicts. Validates the oracle signature before triggering any payout. Also handles admin override calls.

```solidity
address public trustedOracle;

struct Verdict {
    uint256 taskId;
    address participant;
    uint256 score;
    bool passed;
    string verdictType;  // "auto" | "ai_pass" | "ai_fail" | "admin_accept" | "admin_reject"
    uint256 timestamp;
}

function submitVerdict(Verdict calldata verdict, bytes calldata signature) external
// 1. Verify signature matches trustedOracle
// 2. Confirm no double-payout for this taskId + wallet
// 3. If passed: call EscrowVault.releasePayout() + TyesoNFT.mint()
// 4. Emit SubmissionVerified event

function adminOverride(
    uint256 taskId,
    address participant,
    bool accept,
    string calldata adminReason
) external onlyAdmin
// Admin manually accepts or rejects a borderline submission
// If accept: triggers payout
// If reject: records rejection on-chain with reason
// Emit AdminOverride event
```

### Events

```solidity
event TaskPublished(uint256 indexed taskId, string title, bool requiresAI, uint256 deadline);
event WorkSubmitted(uint256 indexed taskId, address indexed participant, string verdictType);
event SubmissionVerified(uint256 indexed taskId, address indexed participant, uint256 score, bool passed, string verdictType);
event RewardReleased(uint256 indexed taskId, address indexed participant, uint256 coins, bool nftMinted);
event AdminOverride(uint256 indexed taskId, address indexed participant, bool accepted, string reason);
```

### Deployment order

1. Deploy `TaskCoin.sol`
2. Deploy `TyesoNFT.sol`
3. Deploy `EscrowVault.sol` — pass TaskCoin address
4. Deploy `TaskRegistry.sol`
5. Deploy `VerifierOracle.sol` — pass EscrowVault and TyesoNFT addresses
6. Grant oracle role in EscrowVault and TyesoNFT to the VerifierOracle contract address

---

## 6. Task types and verification

Tyeso has five task types split into two verification paths based on whether the work needs quality judgement or just correctness checking.

### Verification path summary

| Task type | Requires AI? | Verification method |
|---|---|---|
| Survey | No | Completeness check — all questions answered meaningfully |
| Quiz | No | Answer matching — compared to stored answer key |
| Short essay | Yes | Gemini 2.5 Flash scores against rubric |
| Report | Yes | Gemini 2.5 Flash scores against rubric |
| Assignment | Yes | Gemini 2.5 Flash scores against rubric + admin reviews evidence |

---

### Non-AI tasks

These tasks have objective, checkable answers. The backend verifies them instantly with no AI call.

#### Task 1 — Survey: What do you know about Web3?

A structured survey with open questions about the participant's current understanding of Web3, blockchain, and digital wallets. The goal is not to test correctness — it is to capture genuine reflection from the participant.

**What the participant submits:** Answers to 5 open questions about their current knowledge of Web3.

**How it is verified (no AI):**
- All 5 questions must have a non-empty answer
- Each answer must be at least 10 characters (filters blank or single-word spam)
- No two answers can be identical (filters copy-paste across fields)

**Pass condition:** All 5 questions answered with meaningful individual responses
**Reward:** 10 TASK + Web3 Explorer NFT

---

#### Task 2 — Quiz: Smart contract basics

A multiple-choice and short-answer quiz testing foundational knowledge of smart contracts, wallets, and blockchain concepts.

**What the participant submits:** Answers to 5 quiz questions (mix of multiple choice and short answer).

**How it is verified (no AI):** Multiple choice answers are compared directly to the stored answer key. Short answers are checked for the presence of required keywords. Score = (correct answers / total) × 100.

**Sample questions:**
1. What is a smart contract? *(multiple choice)*
2. Which of these cannot be changed once a smart contract is deployed? *(multiple choice)*
3. In one sentence, explain what a crypto wallet stores. *(short answer — keyword check for "private key")*
4. True or false: a smart contract needs a bank to process payments. *(true/false)*
5. What does "trustless" mean in blockchain? *(short answer — keyword check)*

**Pass condition:** Score >= 70/100
**Reward:** 20 TASK + Quiz Master NFT

---

### AI-verified tasks

These tasks produce open-ended written work that requires quality judgement. Gemini 2.5 Flash reads each submission and scores it against a rubric defined by Tyeso.

**What the AI checks for every AI task:**
- Is the content actually about the assigned topic? (relevance)
- Is the information factually accurate? (accuracy)
- Did the participant write this themselves? (originality)
- Does it follow the required structure and length? (format)

---

#### Task 3 — Short essay: Explain what a crypto wallet is

**What the participant must do:**
Write a short essay of 200 to 400 words explaining what a crypto wallet is, what it stores, and why it matters in Web3. Write in your own words as if explaining to someone who has never heard of blockchain.

**Why this task exists:** Writing a clear explanation forces genuine understanding. You cannot explain something you do not understand. This is the most direct comprehension test in the season.

**AI rubric:**

| Criterion | What AI checks | Points |
|---|---|---|
| Relevance | Does the essay actually explain wallets and stay on topic throughout? | 30 |
| Technical accuracy | Are the facts correct? For example, does the participant correctly state that wallets store private keys rather than coins? | 30 |
| Originality | Is this written in the participant's own words and not copied from a website or generated as filler? | 20 |
| Structure and clarity | Does it have an introduction, a body, and a conclusion? Is it readable? | 20 |

**Pass threshold:** 65 / 100
**Reward:** 30 TASK + Web3 Writer NFT

---

#### Task 4 — Report: How smart contracts work

**What the participant must do:**
Write a report of 400 to 800 words explaining how smart contracts work. The report must cover at least three of these concepts: what a smart contract is, how it executes automatically without a middleman, why it is considered trustless, what blockchain it runs on, and a real-world use case.

**Why this task exists:** A report requires more depth than an essay. It tests whether the participant can research a topic, structure an argument, and explain a technical concept coherently — all skills relevant to working in Web3.

**AI rubric:**

| Criterion | What AI checks | Points |
|---|---|---|
| Concept coverage | Does the report cover at least 3 of the required concepts clearly? | 35 |
| Technical accuracy | Are the explanations factually correct with no fundamental errors? | 30 |
| Originality | Participant's own writing — not copied text or AI-generated filler | 20 |
| Structure | Clear introduction, organised body paragraphs, conclusion present | 15 |

**Pass threshold:** 65 / 100
**Reward:** 50 TASK + Web3 Researcher NFT

---

#### Task 5 — Assignment: Interact with Monad testnet

**What the participant must do:**
This is a hands-on practical task. The participant must complete all three steps:

Step 1 — Set up Monad testnet in MetaMask:
- Open MetaMask and add a new network
- Enter the Monad testnet details: RPC URL `https://testnet-rpc.monad.xyz`, Chain ID `10143`, currency symbol `MON`

Step 2 — Get testnet tokens and send a transaction:
- Visit the Monad faucet at `https://faucet.monad.xyz` and request free testnet MON
- Send a small amount of testnet MON to the Tyeso task wallet address (provided on the task page)
- Take a screenshot of the MetaMask transaction confirmation screen showing the transaction was sent

Step 3 — Write a reflection:
- Write 100 to 200 words describing what you did, what you observed, and what you now understand about sending a transaction on a blockchain

Submit both the screenshot and the written reflection together.

**Why this task exists:** This is the only task where the participant does something real on-chain. Configuring a network, using a faucet, signing a transaction, and reflecting on it is the most direct proof of practical Web3 literacy. It is also the most memorable task — participants will remember the first time they actually used a blockchain.

**AI rubric:**

| Criterion | What AI checks | Points |
|---|---|---|
| Screenshot validity | Does the screenshot show a MetaMask or explorer confirmation? Does it reference Monad testnet? | 40 |
| Correct network used | Does the screenshot or reflection confirm Monad testnet and not another network? | 25 |
| Reflection quality | Does the written part explain what happened in the participant's own words with genuine understanding? | 35 |

**Pass threshold:** 70 / 100
**Reward:** 100 TASK + Monad Builder NFT

> **Admin note for Task 5:** The admin should personally check every Task 5 submission in the review queue. The AI cannot confirm a screenshot has not been fabricated. Use the AI score as a first filter but treat your own visual review as the final authority for this task.

---

## 7. AI verifier design

### When AI is used

Gemini 2.5 Flash is called only for Task 3 (essay), Task 4 (report), and Task 5 (assignment). Tasks 1 and 2 use automatic answer matching and never call the AI API.

### AI model

**Google Gemini 2.5 Flash** via the Google AI SDK (`@google/generative-ai`).

Chosen because:
- Fast response time suitable for real-time web feedback
- Strong structured JSON output
- Cost-effective for high submission volumes
- Good at evaluating written work quality against a rubric

### Gemini prompt structure

```javascript
const systemPrompt = `
You are the official AI verifier for Tyeso's Web3 education platform.

SEASON THEME: ${theme.name}
THEME CONTEXT: ${theme.description}

TASK: ${task.title}
TASK INSTRUCTIONS: ${task.instructions}
PASS THRESHOLD: ${task.threshold}/100

RUBRIC:
${task.criteria.map(c => `- ${c.name} (${c.points} points): ${c.description}`).join('\n')}

Evaluate the submission below. Respond ONLY in valid JSON with no extra text outside the object:
{
  "score": <integer 0-100>,
  "passed": <true if score >= threshold, false otherwise>,
  "criteria_scores": {
    "<criterion_name>": <integer score out of max points>
  },
  "confidence": <"high" | "medium" | "low">,
  "reason": "<2-3 sentence plain English explanation suitable to show the participant>"
}
`;
```

### Confidence handling and admin override

The admin has the right to accept or reject any submission regardless of the AI score. The AI is a scoring tool, not the final decision-maker. The admin is always the judge for borderline cases.

| Score | AI confidence | Automatic action | Admin involvement |
|---|---|---|---|
| >= threshold | High or medium | Auto-pass — reward released immediately | Admin can reverse if fraud suspected |
| >= threshold | Low | Auto-pass — reward released, flagged in dashboard | Admin notified, can reverse within 24 hours |
| < threshold | Any | Submission enters admin review queue — no automatic rejection | **Admin must decide: accept or reject** |

**Admin review queue exists so that a low AI score is never a final rejection without a human seeing the work.** The admin may accept a submission the AI scored below the threshold if they judge the work to be genuinely good. They may also reject a submission the AI passed if they identify plagiarism or fraud.

**Admin override actions:**

| Action | When to use | On-chain effect |
|---|---|---|
| Accept | AI scored low but admin judges the work is genuinely good | Calls `adminOverridePayout()` — reward released, admin reason recorded on-chain |
| Reject | AI scored low and admin agrees it does not meet standard | Calls `adminOverride(reject)` — rejection with reason recorded on-chain |
| Hold | Admin needs more time to decide | Submission stays in queue — no action taken yet |

All admin override decisions emit an `AdminOverride` event on Monad and are visible on the block explorer.

### Error handling

| Error | What happens |
|---|---|
| Gemini returns malformed JSON | Submission moved to admin queue with error flag |
| Gemini API timeout | Retry once after 5 seconds — if still fails, move to admin queue |
| Score exactly equals threshold | Treated as pass |
| Submission is empty or under 50 characters | Rejected before calling AI — instant fail, no API cost |
| Participant already rewarded for this task | Smart contract rejects the duplicate transaction |

### Verdict signing (Node.js)

```javascript
const { ethers } = require('ethers');

async function signVerdict(verdict, oraclePrivateKey) {
  const wallet = new ethers.Wallet(oraclePrivateKey);
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    ['uint256', 'address', 'uint256', 'bool', 'string', 'uint256'],
    [verdict.taskId, verdict.participant, verdict.score,
     verdict.passed, verdict.verdictType, verdict.timestamp]
  );
  const hash = ethers.keccak256(encoded);
  const signature = await wallet.signMessage(ethers.getBytes(hash));
  return signature;
}
```

---

## 8. Reward system

### Per-task rewards — Season 1

| Task | Verification | Coins (TASK) | NFT badge |
|---|---|---|---|
| Task 1 — Survey | Non-AI | 10 TASK | Web3 Explorer |
| Task 2 — Quiz | Non-AI | 20 TASK | Quiz Master |
| Task 3 — Short essay | AI | 30 TASK | Web3 Writer |
| Task 4 — Report | AI | 50 TASK | Web3 Researcher |
| Task 5 — Assignment | AI | 100 TASK | Monad Builder |

### NFT badge tiers

Automatically minted by the smart contract based on cumulative completions in a season.

| Tier | Condition | Badge name |
|---|---|---|
| Starter | Complete any 1 task | Web3 Learner — Season 1 |
| Scholar | Complete any 3 tasks | Web3 Scholar — Season 1 |
| Master | Complete all 5 tasks | Web3 Master — Season 1 |

The Master badge is the most prestigious badge of the season. When the contract detects 5 task completions from the same wallet in Season 1 it automatically mints the Master badge in the same transaction as the final task payout.

### Escrow funding estimate — Season 1

| Task | Reward | Max participants | Total locked |
|---|---|---|---|
| Survey | 10 TASK | 500 | 5,000 TASK |
| Quiz | 20 TASK | 500 | 10,000 TASK |
| Short essay | 30 TASK | 500 | 15,000 TASK |
| Report | 50 TASK | 500 | 25,000 TASK |
| Assignment | 100 TASK | 500 | 50,000 TASK |
| **Total** | | | **105,000 TASK** |

Tyeso deposits 105,000 TASK into EscrowVault before the season opens. Unclaimed funds are returned to the Tyeso treasury wallet after the season deadline.

### TASK coin utility

- Earned by completing Tyeso tasks
- Tradeable on Monad ecosystem DEX (future phase)
- Redeemable for premium Tyeso course content (future phase)
- Displayed on participant profile as lifetime earnings

---

## 9. Participant website features

This is the primary deliverable. Build this first before the admin dashboard.

### Page 1 — Home / task list

- Season banner showing current theme name, dates, and a short description
- Grid of task cards — one per task
- Each card shows:
  - Task title and type
  - Verification badge: "Auto-verified" or "AI-verified"
  - Reward: X TASK + NFT badge name
  - Deadline countdown
  - Participant status: Not started / Submitted / Passed / Failed / Under review
  - Start task button (disabled after deadline or if already passed)

### Page 2 — Task detail and submission

- Full task title and instructions
- Reward displayed prominently
- Submission input varies by task type:
  - Survey and quiz: form fields or radio buttons per question
  - Essay and report: large text area with live character count
  - Assignment: text area for reflection + file upload for screenshot
- Submit button — disabled until wallet connected
- Clear wallet connection prompt if not yet connected

### Page 3 — Verdict screen

Shown immediately after submission is processed.

**Passed (AI task):**
```
Task: Explain what a crypto wallet is
Your score: 78 / 100   PASSED

On-theme relevance:    24 / 30
Technical accuracy:    25 / 30
Originality:           18 / 20
Structure:             11 / 20

AI note: Strong understanding of wallets and private keys.
The structure section was missing a clear conclusion paragraph.

Your reward has been sent to your wallet.
30 TASK coins  +  Web3 Writer NFT

[View transaction on Monad Explorer]    [View NFT in wallet]
```

**Failed (AI task):**
```
Your score: 38 / 100   Did not pass

AI note: The submission was mostly off-topic. The essay
discussed cryptocurrency prices rather than explaining how
wallets work. Please re-read the task instructions and try again.

[Back to tasks]
```

**Under admin review:**
```
Your submission has been received and is under review.
Our team will notify you of the outcome shortly.
```

**Passed (non-AI task):**
```
Quiz completed   PASSED   Score: 80 / 100

Your reward has been sent to your wallet.
20 TASK coins  +  Quiz Master NFT

[View transaction on Monad Explorer]
```

### Page 4 — My profile

- Connected wallet address
- NFT badge gallery — all badges earned across all seasons, displayed as cards
- TASK coin balance (live read from contract)
- Submission history table: task name, date submitted, score, status, reward received

### Wallet connection

Supported: MetaMask and any EVM-compatible injected wallet.
Required network: Monad testnet (chainId 10143).
Show a clear prompt to switch network if wrong chain is detected.

---

## 10. Admin dashboard features

Build the admin dashboard after the participant website and core contract loop are working. It is a secondary deliverable.

### Access

Password-protected page at `/admin`. Authentication uses admin wallet signature — no separate username and password needed.

### Section 1 — Overview

- Live stats: total participants, total submissions this season, AI pass rate, coins rewarded
- Active season name and dates
- Flagged and pending review count (highlighted in red if above zero)
- Quick links to all other sections

### Section 2 — Season and theme management

- Edit season name, description, start and end dates
- Edit AI theme context — the paragraph sent to Gemini as background for every AI task this season. More specific = more accurate AI scoring.
- Toggle season status: Live / Paused / Ended

### Section 3 — Task management

Create, edit, pause, and end tasks.

**Task creation form:**
- Task title
- Task type (Survey / Quiz / Essay / Report / Assignment)
- Verification type (auto-selected based on type but overrideable)
- Task instructions shown to participants
- For quiz tasks: answer key per question
- For AI tasks: rubric criteria with name, description, and point value
- Pass threshold slider (40 to 90)
- Coin reward amount
- NFT toggle and badge name
- Deadline date and time

**Per-task actions:**
- Publish to chain — calls `publishTask()` on smart contract
- Fund escrow — deposit TASK coins for this task's reward pool
- Pause — stops new submissions without cancelling existing ones
- End early — sets deadline to now and closes the task

### Section 4 — Admin review queue

The most important admin feature. This is where all borderline AI submissions land.

Each item in the queue shows:
- Participant wallet address
- Task name
- Full submission text (or screenshot + reflection for Task 5)
- AI score breakdown per criterion
- AI reason text
- AI confidence level
- Time submitted

**Admin actions per item:**
- Accept — override to pass, trigger reward payout on-chain, record reason
- Reject — confirm fail, record reason on-chain
- Hold — keep in queue for later review

All decisions are permanent and visible on Monad block explorer.

### Section 5 — All submissions

Full log of every submission. Filterable by task, status, and date. Columns: wallet, task, score, status, verdict type (auto / AI / admin override), date, reward sent.

### Section 6 — Treasury

- TASK balance locked per task in escrow
- Total coins rewarded this season
- Total NFTs minted
- Deposit more TASK into any task's escrow
- Reclaim expired escrow after season deadline

---

## 11. Tech stack

### Smart contracts

| Tool | Purpose |
|---|---|
| Solidity 0.8.x | Contract language |
| Hardhat | Development, testing, deployment |
| OpenZeppelin | ERC-20 and ERC-721 base contracts |
| ethers.js | Contract interaction from backend |
| Monad testnet | Deployment target (chainId 10143) |

### Backend

| Tool | Purpose |
|---|---|
| Node.js + Express | API server |
| `@google/generative-ai` | Gemini 2.5 Flash SDK |
| ethers.js | Sign verdicts and call smart contract |
| dotenv | Manage private keys and API keys |

### Frontend

| Tool | Purpose |
|---|---|
| Next.js 14 | React framework |
| wagmi v2 | Wallet connection |
| viem | Ethereum contract reads and writes |
| Tailwind CSS | Styling |

### Environment variables

```env
# .env — never commit this file

PRIVATE_KEY=<admin wallet private key>
ORACLE_PRIVATE_KEY=<oracle wallet private key — different from admin>
GEMINI_API_KEY=<Google AI Studio API key>
PLATFORM_CONTRACT_ADDRESS=<deployed VerifierOracle address>
NFT_CONTRACT_ADDRESS=<deployed TyesoNFT address>
TOKEN_CONTRACT_ADDRESS=<deployed TaskCoin address>
MONAD_RPC_URL=https://testnet-rpc.monad.xyz
```

> **Security rule:** Always use two separate wallets — one admin wallet for publishing tasks and overrides, one oracle wallet for submitting AI verdicts. If the oracle key is ever compromised, the admin can update the trusted oracle address in the contract without touching the treasury.

### Monad testnet details

| Field | Value |
|---|---|
| Network name | Monad Testnet |
| RPC URL | https://testnet-rpc.monad.xyz |
| Chain ID | 10143 |
| Currency | MON |
| Explorer | https://testnet.monadexplorer.com |
| Faucet | https://faucet.monad.xyz |

### Hardhat network config

```javascript
// hardhat.config.js
networks: {
  monadTestnet: {
    url: process.env.MONAD_RPC_URL,
    chainId: 10143,
    accounts: [process.env.PRIVATE_KEY]
  }
}
```

### Gemini API call example

```javascript
const { GoogleGenerativeAI } = require('@google/generative-ai');
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function verifySubmission(task, submissionText) {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
  const result = await model.generateContent([
    { text: buildRubricPrompt(task) },
    { text: `SUBMISSION:\n${submissionText}` }
  ]);
  const raw = result.response.text();
  return JSON.parse(raw);
  // returns { score, passed, criteria_scores, confidence, reason }
}
```

### Folder structure

```
tyeso-platform/
├── contracts/
│   ├── TaskCoin.sol
│   ├── TyesoNFT.sol
│   ├── EscrowVault.sol
│   ├── TaskRegistry.sol
│   └── VerifierOracle.sol
├── scripts/
│   ├── deploy.js
│   └── publishTask.js
├── backend/
│   ├── server.js
│   ├── verifier.js          <- Gemini 2.5 Flash integration
│   ├── autoVerifier.js      <- Answer matching for survey and quiz
│   ├── signer.js            <- Oracle signing logic
│   └── rubrics/
│       ├── task3_essay.js
│       ├── task4_report.js
│       └── task5_assignment.js
├── frontend/
│   ├── pages/
│   │   ├── index.js         <- Task listing
│   │   ├── task/[id].js     <- Task detail and submission form
│   │   ├── verdict/[id].js  <- Verdict screen
│   │   └── profile.js       <- NFT collection and coin balance
│   ├── components/
│   │   ├── TaskCard.jsx
│   │   ├── SubmissionForm.jsx
│   │   ├── VerdictScreen.jsx
│   │   └── WalletConnect.jsx
│   └── lib/
│       └── wagmiConfig.js
├── admin/
│   ├── pages/
│   │   ├── index.js         <- Overview
│   │   ├── tasks.js         <- Task management
│   │   ├── queue.js         <- Admin review queue
│   │   ├── submissions.js   <- All submissions
│   │   └── treasury.js      <- Escrow and rewards
│   └── components/
│       ├── ReviewCard.jsx
│       └── TaskForm.jsx
├── hardhat.config.js
├── .env
└── README.md
```

### Quick start commands

```bash
# Install contract dependencies
npm install hardhat @openzeppelin/contracts ethers dotenv

# Install backend dependencies
npm install express cors @google/generative-ai ethers dotenv

# Set up frontend
npx create-next-app frontend
cd frontend && npm install wagmi viem @tanstack/react-query

# Compile contracts
npx hardhat compile

# Deploy to Monad testnet
npx hardhat run scripts/deploy.js --network monadTestnet

# Publish first task on-chain
npx hardhat run scripts/publishTask.js --network monadTestnet

# Start backend
node backend/server.js

# Start frontend (separate terminal)
cd frontend && npm run dev
```

---

## 12. Future roadmap

### Phase 2 — Full launch (Week 2–4 after demo)

- [ ] All 5 task types live with real participants
- [ ] Admin dashboard fully deployed and operational
- [ ] Season 1 officially open with funded escrow
- [ ] NFT tier badges (Scholar, Master) auto-minted by contract
- [ ] Participant profile page with NFT gallery and coin history
- [ ] Mobile-responsive design

### Phase 3 — Growth (Month 2–3)

- [ ] TASK coin listed on a Monad ecosystem DEX
- [ ] Season 2 theme launch (e.g. DeFi fundamentals)
- [ ] Leaderboard — top participants ranked by total score and coins earned
- [ ] Course unlock system — redeem TASK coins for premium Tyeso content
- [ ] Wallet or email notification when admin review is complete

### Phase 4 — Scale (Month 4–6)

- [ ] DAO governance — top participants earn voting rights on future season themes
- [ ] Open API — other education companies can use Tyeso's verification layer
- [ ] Multi-language support
- [ ] Integration with Monad DeFi — stake TASK coins for yield
- [ ] W3C verifiable credentials — NFT badges exportable for LinkedIn and CVs

---

*Document version 2.0 — Tyeso Web3 Education Platform — May 2026*
*AI verification by Google Gemini 2.5 Flash · Deployed on Monad testnet*
