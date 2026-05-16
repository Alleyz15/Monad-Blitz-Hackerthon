export const TASK_CATALOG = [
  {
    title: "Survey: What do you know about Web3?",
    type: "survey",
    requiresAI: false,
    reward: "10",
    prompt: "Answer the onboarding survey so Tyeso can understand your Web3 starting point.",
    placeholder: "Tell us your current Web3 experience in 2-3 sentences.",
  },
  {
    title: "Quiz: Smart contract basics",
    type: "quiz",
    requiresAI: false,
    reward: "20",
    prompt: "Choose the correct statement: what is a smart contract?",
    choices: [
      "A program that runs on a blockchain",
      "A normal PDF agreement",
      "A browser wallet password",
    ],
    answer: "A program that runs on a blockchain",
  },
  {
    title: "Short essay: Explain what a crypto wallet is",
    type: "essay",
    requiresAI: true,
    reward: "30",
    prompt: "Explain what a crypto wallet is and why seed phrases matter.",
    placeholder: "Write a clear explanation in your own words.",
  },
  {
    title: "Report: How smart contracts work",
    type: "report",
    requiresAI: true,
    reward: "50",
    prompt: "Write a short report on how smart contracts execute and why immutability matters.",
    placeholder: "Structure your report with a claim, explanation, and example.",
  },
  {
    title: "Assignment: Interact with Monad testnet",
    type: "assignment",
    requiresAI: true,
    reward: "100",
    prompt: "Submit your transaction hash and a short reflection after interacting with Monad testnet.",
    placeholder: "Paste tx hash, then explain what you did and what you learned.",
  },
];

export const NETWORKS = {
  localhost: {
    label: "Localhost",
    chainId: 31337,
    chainHex: "0x7a69",
    rpcUrl: "http://127.0.0.1:8545",
    explorer: "",
    deploymentPath: "/deployments/localhost.json",
    contracts: {
      taskCoin: "",
      tyesoNft: "",
      tyesoPlatform: "",
    },
  },
  hardhat: {
    label: "Hardhat",
    chainId: 31337,
    chainHex: "0x7a69",
    rpcUrl: "http://127.0.0.1:8545",
    explorer: "",
    deploymentPath: "/deployments/hardhat.json",
    contracts: {
      taskCoin: "",
      tyesoNft: "",
      tyesoPlatform: "",
    },
  },
  monadTestnet: {
    label: "Monad Testnet",
    chainId: 10143,
    chainHex: "0x279f",
    rpcUrl: "https://testnet-rpc.monad.xyz",
    explorer: "https://testnet.monadexplorer.com",
    deploymentPath: "",
    contracts: {
      taskCoin: "",
      tyesoNft: "",
      tyesoPlatform: "",
    },
  },
};

export const DEFAULT_NETWORK = localStorage.getItem("tyeso:network") || "localhost";
