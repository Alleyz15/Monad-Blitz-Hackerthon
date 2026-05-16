import { DEFAULT_NETWORK, NETWORKS, TASK_CATALOG } from "./config/contracts.js";

const { ethers } = window;

const PLATFORM_ABI = [
  "function owner() view returns (address)",
  "function oracle() view returns (address)",
  "function taskCount() view returns (uint256)",
  "function tasks(uint256) view returns (uint256 taskId,string title,string submissionType,bool requiresAI,uint256 rewardCoins,bool rewardNFT,uint256 deadline,bytes32 contentHash,bool active,uint256 totalSubmissions,uint256 totalPassed,string season,string theme)",
  "function getTask(uint256) view returns ((uint256 taskId,string title,string submissionType,bool requiresAI,uint256 rewardCoins,bool rewardNFT,uint256 deadline,bytes32 contentHash,bool active,uint256 totalSubmissions,uint256 totalPassed,string season,string theme))",
  "function hasPaid(uint256,address) view returns (bool)",
  "function verdictDigest((uint256 taskId,address participant,uint256 score,bool passed,string verdictType,uint256 timestamp,bytes32 nonce)) view returns (bytes32)",
  "function submitVerdict((uint256 taskId,address participant,uint256 score,bool passed,string verdictType,uint256 timestamp,bytes32 nonce),bytes signature)",
  "function publishTask(string title,string submissionType,bool requiresAI,uint256 rewardCoins,bool rewardNFT,uint256 deadline,bytes32 contentHash,string season,string theme) returns (uint256)",
  "function fundTask(uint256 taskId,uint256 amount)",
  "function adminOverride(uint256 taskId,address participant,bool accept,string reason)",
];

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function symbol() view returns (string)",
];

const NFT_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function hasClaimed(uint256,address) view returns (bool)",
];

const state = {
  networkKey: DEFAULT_NETWORK,
  role: localStorage.getItem("tyeso:role") || "participant",
  account: "",
  roleConnected: {
    participant: false,
    admin: false,
  },
  owner: "",
  provider: null,
  signer: null,
  contracts: null,
  deployment: null,
  tasks: [],
  selectedTaskId: null,
};

const $ = (id) => document.getElementById(id);
const short = (value) => value ? `${value.slice(0, 6)}...${value.slice(-4)}` : "-";

function setResult(node, message, isError = false) {
  node.textContent = message;
  node.classList.toggle("hidden", false);
  node.classList.toggle("error", isError);
}

function clearResult(node) {
  node.textContent = "";
  node.classList.add("hidden");
  node.classList.remove("error");
}

function taskMetaFromCatalog(taskId) {
  return TASK_CATALOG[Number(taskId) - 1] || TASK_CATALOG[0];
}

function normaliseTask(task, taskId) {
  const catalog = taskMetaFromCatalog(taskId);
  return {
    id: Number(task.taskId || taskId),
    title: task.title || catalog.title,
    submissionType: task.submissionType || catalog.type,
    requiresAI: Boolean(task.requiresAI ?? catalog.requiresAI),
    rewardCoins: task.rewardCoins ? ethers.formatUnits(task.rewardCoins, 18) : catalog.reward,
    rewardNFT: Boolean(task.rewardNFT ?? true),
    deadline: Number(task.deadline || 0),
    active: Boolean(task.active ?? true),
    totalSubmissions: Number(task.totalSubmissions || 0),
    totalPassed: Number(task.totalPassed || 0),
    prompt: catalog.prompt,
    placeholder: catalog.placeholder,
    choices: catalog.choices || [],
    answer: catalog.answer || "",
  };
}

async function loadDeployment(networkKey) {
  const network = NETWORKS[networkKey] || NETWORKS.localhost;
  const saved = JSON.parse(localStorage.getItem(`tyeso:contracts:${networkKey}`) || "{}");
  const envConfig = await loadFrontendEnv();

  if (network.deploymentPath) {
    try {
      const response = await fetch(network.deploymentPath, { cache: "no-store" });
      if (response.ok) {
        const deployment = await response.json();
        return {
          ...network,
          contracts: {
            taskCoin: deployment.taskCoin || saved.taskCoin || "",
            tyesoNft: deployment.tyesoNft || saved.tyesoNft || "",
            tyesoPlatform: deployment.tyesoPlatform || saved.tyesoPlatform || "",
          },
        };
      }
    } catch (_) {
      // Fall through to saved/manual config.
    }
  }

  return {
    ...network,
    contracts: {
      ...network.contracts,
      ...(networkKey === "monadTestnet" ? {
        taskCoin: envConfig.taskCoin || "",
        tyesoNft: envConfig.tyesoNft || "",
        tyesoPlatform: envConfig.tyesoPlatform || "",
      } : {}),
      ...saved,
    },
  };
}

async function loadFrontendEnv() {
  try {
    const response = await fetch("/frontend-env.json", { cache: "no-store" });
    if (response.ok) {
      return response.json();
    }
  } catch (_) {
    // The app can still run with deployment JSON or manual localStorage config.
  }
  return {};
}

function networkKeyForChain(chainId) {
  const match = Object.entries(NETWORKS).find(
    ([, network]) => Number(network.chainId) === Number(chainId)
  );
  return match ? match[0] : state.networkKey;
}

async function initialiseContracts() {
  state.deployment = await loadDeployment(state.networkKey);
  const { taskCoin, tyesoNft, tyesoPlatform } = state.deployment.contracts;

  if (!taskCoin || !tyesoNft || !tyesoPlatform) {
    state.contracts = null;
    $("contractStatus").textContent = `Missing ${state.deployment.label} addresses`;
    $("contractStatus").className = "status-pill bad";
    return;
  }

  const readProvider = state.provider || new ethers.JsonRpcProvider(state.deployment.rpcUrl);
  const runner = state.signer || readProvider;
  state.contracts = {
    platform: new ethers.Contract(tyesoPlatform, PLATFORM_ABI, runner),
    taskCoin: new ethers.Contract(taskCoin, ERC20_ABI, runner),
    tyesoNft: new ethers.Contract(tyesoNft, NFT_ABI, runner),
  };
  state.owner = await state.contracts.platform.owner();

  $("contractStatus").textContent = `Contracts ready`;
  $("contractStatus").className = "status-pill";
}

function isAdminWallet() {
  return Boolean(
    state.account &&
    state.owner &&
    state.account.toLowerCase() === state.owner.toLowerCase()
  );
}

async function currentOracle() {
  if (!state.contracts) {
    return "";
  }
  return state.contracts.platform.oracle();
}

async function isOracleWallet() {
  if (!state.account || !state.contracts) {
    return false;
  }
  const oracle = await currentOracle();
  return state.account.toLowerCase() === oracle.toLowerCase();
}

async function isParticipantWallet() {
  return Boolean(state.account) && !isAdminWallet() && !(await isOracleWallet());
}

async function connectWallet() {
  if (!window.ethereum) {
    alert("No wallet found. Install MetaMask or another injected wallet.");
    return;
  }

  try {
    state.provider = new ethers.BrowserProvider(window.ethereum);
    const accounts = await state.provider.send("eth_requestAccounts", []);
    await setActiveAccount(accounts[0] || "");
  } catch (err) {
    setWalletButton("Connect failed", true);
    $("contractStatus").textContent = "Contracts ready";
    $("contractStatus").className = "status-pill";
    const gate = state.role === "admin" ? $("adminGate") : $("participantGate");
    if (gate) {
      setResult(gate, err.shortMessage || err.message || "Wallet connection failed.", true);
    }
  }
}

async function setActiveAccount(account) {
  state.account = account;
  state.roleConnected.participant = false;
  state.roleConnected.admin = false;

  if (!state.account) {
    state.signer = null;
    updateWalletButtonForRole();
    resetRoleStats();
    return;
  }

  state.signer = await state.provider.getSigner();
  const walletNetwork = await state.provider.getNetwork();
  const walletNetworkKey = networkKeyForChain(walletNetwork.chainId);
  if (walletNetworkKey !== state.networkKey) {
    state.networkKey = walletNetworkKey;
    localStorage.setItem("tyeso:network", state.networkKey);
    $("networkSelect").value = state.networkKey;
  }

  setWalletButton(short(state.account));
  await initialiseContracts();
  await markRoleConnection();
  await refreshAll();
}

async function markRoleConnection() {
  if (state.role === "admin") {
    state.roleConnected.admin = isAdminWallet();
    if (!state.roleConnected.admin) {
      setWalletButton("Wrong wallet", true);
    }
    return;
  }

  state.roleConnected.participant = await isParticipantWallet();
  if (!state.roleConnected.participant) {
    setWalletButton("Wrong wallet", true);
  }
}

function isRoleConnected(role = state.role) {
  return Boolean(state.roleConnected[role]);
}

function setWalletButton(label, isError = false) {
  $("connectBtn").textContent = label;
  $("connectBtn").classList.toggle("wallet-error", isError);
}

function updateWalletButtonForRole() {
  if (!state.account || !isRoleConnected()) {
    setWalletButton(state.role === "admin" ? "Connect Admin" : "Connect Participant");
    return;
  }
  setWalletButton(short(state.account));
}

function resetRoleStats() {
  if (state.role === "participant" && !isRoleConnected("participant")) {
    $("taskBalance").textContent = "-";
    $("badgeBalance").textContent = "-";
    $("oracleStatus").textContent = "-";
  }
  if (state.role === "admin" && !isRoleConnected("admin")) {
    $("adminStatus").textContent = "Not connected";
    $("adminStatus").classList.add("admin-warn");
  }
}

async function switchWalletNetwork() {
  if (!window.ethereum) {
    return;
  }
  const network = NETWORKS[state.networkKey];
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: network.chainHex }],
    });
  } catch (err) {
    if (err.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: network.chainHex,
          chainName: network.label,
          rpcUrls: [network.rpcUrl],
          nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
        }],
      });
    } else {
      throw err;
    }
  }
}

async function loadTasks() {
  if (!state.contracts) {
    state.tasks = TASK_CATALOG.map((task, index) => normaliseTask({
      taskId: index + 1,
      title: task.title,
      submissionType: task.type,
      requiresAI: task.requiresAI,
      rewardCoins: ethers.parseUnits(task.reward, 18),
      rewardNFT: true,
      active: true,
    }, index + 1));
    renderTasks();
    return;
  }

  const count = Number(await state.contracts.platform.taskCount());
  const tasks = [];
  for (let id = 1; id <= count; id += 1) {
    const task = await state.contracts.platform.getTask(id);
    tasks.push(normaliseTask(task, id));
  }

  state.tasks = tasks.length ? tasks : TASK_CATALOG.map((task, index) => normaliseTask({
    taskId: index + 1,
    title: task.title,
    submissionType: task.type,
    requiresAI: task.requiresAI,
    rewardCoins: ethers.parseUnits(task.reward, 18),
    rewardNFT: true,
    active: true,
  }, index + 1));
  renderTasks();
}

function renderTasks() {
  $("taskCount").textContent = state.tasks.length.toString();
  const list = $("taskList");
  list.innerHTML = "";

  state.tasks.forEach((task) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `task-card ${state.selectedTaskId === task.id ? "active" : ""}`;
    button.innerHTML = `
      <h3>${task.id}. ${escapeHtml(task.title)}</h3>
      <div class="task-meta">
        <span class="chip">${escapeHtml(task.submissionType)}</span>
        <span class="chip">${task.requiresAI ? "AI review" : "Auto check"}</span>
        <span class="chip gold">${task.rewardCoins} TASK</span>
        <span class="chip">${task.active ? "Active" : "Paused"}</span>
      </div>
      <p class="muted-text">${task.totalPassed} passed / ${task.totalSubmissions} submissions</p>
    `;
    button.addEventListener("click", () => selectTask(task.id));
    list.appendChild(button);
  });

  if (!state.selectedTaskId && state.tasks[0]) {
    selectTask(state.tasks[0].id);
  }
}

function selectTask(taskId) {
  state.selectedTaskId = taskId;
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) {
    return;
  }

  $("taskTitle").textContent = task.title;
  $("taskPrompt").textContent = task.prompt;
  $("submitWorkBtn").disabled = !task.active;
  clearResult($("submissionResult"));

  const fields = $("submissionFields");
  fields.innerHTML = "";
  if (task.choices.length) {
    const select = document.createElement("select");
    select.name = "answer";
    task.choices.forEach((choice) => {
      const option = document.createElement("option");
      option.value = choice;
      option.textContent = choice;
      select.appendChild(option);
    });
    fields.appendChild(select);
  } else {
    const textarea = document.createElement("textarea");
    textarea.name = "answer";
    textarea.placeholder = task.placeholder || "Submit your work";
    textarea.required = true;
    fields.appendChild(textarea);
  }

  renderTasks();
  updateParticipantGate();
}

function localScore(task, answer) {
  if (task.answer) {
    return answer === task.answer ? 100 : 30;
  }
  const wordCount = answer.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount >= 35) return 82;
  if (wordCount >= 12) return 68;
  return 40;
}

async function requestOracleVerdict(task, answer) {
  const response = await fetch("http://127.0.0.1:4000/api/verdict", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      taskId: task.id,
      participant: state.account,
      answer,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Backend verifier rejected the submission.");
  }

  return {
    ...payload,
    verdict: {
      ...payload.verdict,
      taskId: BigInt(payload.verdict.taskId),
      score: BigInt(payload.verdict.score),
      timestamp: BigInt(payload.verdict.timestamp),
    },
  };
}

async function submitWork(event) {
  event.preventDefault();
  const task = state.tasks.find((item) => item.id === state.selectedTaskId);
  if (!task) return;

  if (!state.account || !state.signer || !state.contracts) {
    setResult($("submissionResult"), "Connect a wallet and make sure contract addresses are loaded first.", true);
    return;
  }
  if (!isRoleConnected("participant") || !(await isParticipantWallet())) {
    setResult($("submissionResult"), "Switch MetaMask to a participant wallet before submitting tasks.", true);
    return;
  }

  const form = new FormData(event.currentTarget);
  const answer = String(form.get("answer") || "");

  try {
    $("submitWorkBtn").disabled = true;
    setResult($("submissionResult"), "Checking submission with backend oracle...");
    const signed = await requestOracleVerdict(task, answer);
    if (!signed.passed) {
      setResult(
        $("submissionResult"),
        `Oracle scored ${signed.score}/100. ${signed.reason}`,
        true
      );
      return;
    }

    setResult(
      $("submissionResult"),
      `Oracle scored ${signed.score}/100. Confirm wallet transaction to record the verdict.`
    );
    const tx = await state.contracts.platform.submitVerdict(
      signed.verdict,
      signed.signature
    );
    setResult($("submissionResult"), `Transaction sent: ${tx.hash}`);
    await tx.wait();
    setResult(
      $("submissionResult"),
      "Verified. TASK reward and NFT badge released."
    );
    await refreshAll();
  } catch (err) {
    setResult($("submissionResult"), err.shortMessage || err.message, true);
  } finally {
    $("submitWorkBtn").disabled = !task.active;
  }
}

async function refreshBalances() {
  if (!state.account || !state.contracts) {
    $("taskBalance").textContent = "-";
    $("badgeBalance").textContent = "-";
    $("oracleStatus").textContent = "-";
    $("adminStatus").textContent = "-";
    return;
  }

  const [taskBalance, badgeBalance, oracle] = await Promise.all([
    state.contracts.taskCoin.balanceOf(state.account),
    state.contracts.tyesoNft.balanceOf(state.account),
    state.contracts.platform.oracle(),
  ]);

  if (isRoleConnected("participant")) {
    $("taskBalance").textContent = ethers.formatUnits(taskBalance, 18);
    $("badgeBalance").textContent = badgeBalance.toString();
  } else {
    $("taskBalance").textContent = "-";
    $("badgeBalance").textContent = "-";
  }
  if (isRoleConnected()) {
    $("oracleStatus").textContent = state.account.toLowerCase() === oracle.toLowerCase() ? "You" : short(oracle);
  } else {
    $("oracleStatus").textContent = "-";
  }
  if (isRoleConnected("admin") && isAdminWallet()) {
    $("adminStatus").textContent = "Connected";
  } else {
    $("adminStatus").textContent = "Not connected";
  }
  $("adminStatus").classList.toggle("admin-warn", !isRoleConnected("admin") || !isAdminWallet());
  updateAdminGate();
  await updateParticipantGate();
}

async function renderRewards() {
  const list = $("rewardList");
  list.innerHTML = "";

  if (!state.account || !state.contracts) {
    list.innerHTML = `<div class="reward-card">Connect a wallet to view rewards.</div>`;
    return;
  }

  for (const task of state.tasks) {
    const [paid, claimed] = await Promise.all([
      state.contracts.platform.hasPaid(task.id, state.account),
      state.contracts.tyesoNft.hasClaimed(task.id, state.account),
    ]);
    const card = document.createElement("div");
    card.className = "reward-card";
    card.innerHTML = `
      <h3>${escapeHtml(task.title)}</h3>
      <div class="task-meta">
        <span class="chip">${paid ? "TASK paid" : "No TASK yet"}</span>
        <span class="chip">${claimed ? "Badge minted" : "No badge yet"}</span>
      </div>
    `;
    list.appendChild(card);
  }
}

async function handlePublish(event) {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget));
  if (!state.contracts) return;
  if (!isRoleConnected("admin") || !isAdminWallet()) {
    setResult($("adminResult"), `Switch to admin wallet ${short(state.owner)} first.`, true);
    return;
  }

  try {
    const deadline = form.deadline ? Math.floor(new Date(form.deadline).getTime() / 1000) : 0;
    const contentHash = ethers.keccak256(ethers.toUtf8Bytes(form.contentSeed));
    const tx = await state.contracts.platform.publishTask(
      form.title,
      form.submissionType,
      Boolean(form.requiresAI),
      ethers.parseUnits(form.rewardCoins, 18),
      true,
      deadline,
      contentHash,
      form.season,
      form.theme
    );
    setResult($("adminResult"), `Publishing task: ${tx.hash}`);
    await tx.wait();
    setResult($("adminResult"), "Task published.");
    await refreshAll();
  } catch (err) {
    setResult($("adminResult"), err.shortMessage || err.message, true);
  }
}

async function handleFund(event) {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget));
  if (!state.contracts) return;
  if (!isRoleConnected("admin") || !isAdminWallet()) {
    setResult($("adminResult"), `Switch to admin wallet ${short(state.owner)} first.`, true);
    return;
  }

  try {
    const tx = await state.contracts.platform.fundTask(form.taskId, ethers.parseUnits(form.amount, 18));
    setResult($("adminResult"), `Funding task: ${tx.hash}`);
    await tx.wait();
    setResult($("adminResult"), "Task funded.");
    await refreshAll();
  } catch (err) {
    setResult($("adminResult"), err.shortMessage || err.message, true);
  }
}

async function handleOverride(event) {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget));
  if (!state.contracts) return;
  if (!isRoleConnected("admin") || !isAdminWallet()) {
    setResult($("adminResult"), `Switch to admin wallet ${short(state.owner)} first.`, true);
    return;
  }

  try {
    const tx = await state.contracts.platform.adminOverride(
      form.taskId,
      form.participant,
      form.decision === "accept",
      form.reason
    );
    setResult($("adminResult"), `Review submitted: ${tx.hash}`);
    await tx.wait();
    setResult($("adminResult"), "Manual decision recorded.");
    await refreshAll();
  } catch (err) {
    setResult($("adminResult"), err.shortMessage || err.message, true);
  }
}

async function refreshAll() {
  await loadTasks();
  await refreshBalances();
  await renderRewards();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function bindTabs() {
  document.querySelectorAll(".tab").forEach((button) => {
    button.addEventListener("click", () => {
      activateView(button.dataset.view);
    });
  });
}

function activateView(view) {
  document.querySelectorAll(".tab").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach((item) => item.classList.remove("active"));
  $(`${view}View`).classList.add("active");

  const titles = {
    learn: ["Tasks", "Complete tasks, verify your work, and claim TASK rewards."],
    rewards: ["Rewards", "Track TASK payments and NFT badges for the connected wallet."],
    admin: ["Admin Console", "Publish tasks, fund escrow, and review borderline submissions."],
  };
  $("viewTitle").textContent = titles[view][0];
  $("viewSubtitle").textContent = titles[view][1];
}

function applyRole(role) {
  state.role = role;
  localStorage.setItem("tyeso:role", role);

  document.querySelectorAll(".role-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.role === role);
  });

  document.querySelectorAll(".participant-tab").forEach((item) => {
    item.classList.toggle("hidden", role !== "participant");
  });
  document.querySelectorAll(".admin-tab").forEach((item) => {
    item.classList.toggle("hidden", role !== "admin");
  });
  document.querySelectorAll(".participant-stat").forEach((item) => {
    item.classList.toggle("hidden", role !== "participant");
  });
  document.querySelectorAll(".admin-stat").forEach((item) => {
    item.classList.toggle("hidden", role !== "admin");
  });

  activateView(role === "admin" ? "admin" : "learn");
  updateWalletButtonForRole();
  resetRoleStats();
  updateAdminGate();
  updateParticipantGate();
}

function updateAdminGate() {
  const gate = $("adminGate");
  if (!gate || state.role !== "admin") {
    return;
  }

  if (!state.account || !isRoleConnected("admin")) {
    setResult(gate, "Connect the admin wallet to use admin actions.", true);
    setAdminFormsDisabled(true);
    return;
  }

  if (!isAdminWallet()) {
    setResult(gate, `Connected wallet is not admin. Switch to ${short(state.owner)}.`, true);
    setAdminFormsDisabled(true);
    return;
  }

  setResult(gate, `Admin wallet connected: ${short(state.account)}`);
  setAdminFormsDisabled(false);
}

function setAdminFormsDisabled(disabled) {
  document
    .querySelectorAll("#adminView input, #adminView select, #adminView textarea, #adminView button")
    .forEach((input) => {
      input.disabled = disabled;
    });
}

async function updateParticipantGate() {
  const gate = $("participantGate");
  if (!gate || state.role !== "participant") {
    return;
  }

  if (!state.account || !isRoleConnected("participant")) {
    setResult(gate, "Connect a participant wallet to submit tasks.");
    setParticipantActionsDisabled(true);
    return;
  }

  if (isAdminWallet()) {
    setResult(
      gate,
      `This is the admin wallet ${short(state.account)}. Switch MetaMask to a separate participant wallet.`,
      true
    );
    setParticipantActionsDisabled(true);
    return;
  }

  if (await isOracleWallet()) {
    setResult(
      gate,
      `This is the oracle wallet ${short(state.account)}. Switch MetaMask to a participant wallet.`,
      true
    );
    setParticipantActionsDisabled(true);
    return;
  }

  setResult(gate, `Participant wallet connected: ${short(state.account)}`);
  setParticipantActionsDisabled(false);
}

function setParticipantActionsDisabled(disabled) {
  const selectedTask = state.tasks.find((task) => task.id === state.selectedTaskId);
  $("submitWorkBtn").disabled = disabled || !selectedTask || !selectedTask.active;
  document
    .querySelectorAll("#submissionForm select, #submissionForm textarea")
    .forEach((input) => {
      input.disabled = disabled;
    });
}

function bindRoleSwitch() {
  document.querySelectorAll(".role-btn").forEach((button) => {
    button.addEventListener("click", () => applyRole(button.dataset.role));
  });
  applyRole(state.role);
}

function bindNetworkSelect() {
  const select = $("networkSelect");
  Object.entries(NETWORKS).forEach(([key, network]) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = network.label;
    select.appendChild(option);
  });
  select.value = state.networkKey;
  select.addEventListener("change", async () => {
    state.networkKey = select.value;
    localStorage.setItem("tyeso:network", state.networkKey);
    await initialiseContracts();
    await refreshAll();
  });
}

function bindWalletEvents() {
  if (!window.ethereum) {
    return;
  }

  window.ethereum.on("accountsChanged", async (accounts) => {
    state.provider = new ethers.BrowserProvider(window.ethereum);
    await setActiveAccount(accounts[0] || "");
  });

  window.ethereum.on("chainChanged", () => {
    window.location.reload();
  });
}

async function boot() {
  bindTabs();
  bindRoleSwitch();
  bindNetworkSelect();
  bindWalletEvents();
  $("connectBtn").addEventListener("click", connectWallet);
  $("switchNetworkBtn").addEventListener("click", switchWalletNetwork);
  $("refreshBtn").addEventListener("click", refreshAll);
  $("refreshRewardsBtn").addEventListener("click", refreshAll);
  $("submissionForm").addEventListener("submit", submitWork);
  $("publishForm").addEventListener("submit", handlePublish);
  $("fundForm").addEventListener("submit", handleFund);
  $("overrideForm").addEventListener("submit", handleOverride);

  await initialiseContracts();
  await refreshAll();
}

boot().catch((err) => {
  $("contractStatus").textContent = "Frontend error";
  $("contractStatus").className = "status-pill bad";
  console.error(err);
});
