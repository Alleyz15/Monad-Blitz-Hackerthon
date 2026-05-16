const { ethers } = require("hardhat");

const SEASON = "Season 1";
const THEME = "Web3 Education";

const TASKS = [
  {
    title: "Survey: What do you know about Web3?",
    submissionType: "survey",
    requiresAI: false,
    rewardCoins: "10",
    rewardNFT: true,
    deadline: 0,
    contentSeed: "season1-task1-survey-v1",
  },
  {
    title: "Quiz: Smart contract basics",
    submissionType: "quiz",
    requiresAI: false,
    rewardCoins: "20",
    rewardNFT: true,
    deadline: 0,
    contentSeed: "season1-task2-quiz-v1",
  },
  {
    title: "Short essay: Explain what a crypto wallet is",
    submissionType: "essay",
    requiresAI: true,
    rewardCoins: "30",
    rewardNFT: true,
    deadline: 0,
    contentSeed: "season1-task3-essay-v1",
  },
  {
    title: "Report: How smart contracts work",
    submissionType: "report",
    requiresAI: true,
    rewardCoins: "50",
    rewardNFT: true,
    deadline: 0,
    contentSeed: "season1-task4-report-v1",
  },
  {
    title: "Assignment: Interact with Monad testnet",
    submissionType: "assignment",
    requiresAI: true,
    rewardCoins: "100",
    rewardNFT: true,
    deadline: 0,
    contentSeed: "season1-task5-assignment-v1",
  },
];

function buildTaskParams(task) {
  return {
    title: task.title,
    submissionType: task.submissionType,
    requiresAI: task.requiresAI,
    rewardCoins: ethers.parseUnits(task.rewardCoins, 18),
    rewardNFT: task.rewardNFT,
    deadline: task.deadline,
    contentHash: ethers.keccak256(ethers.toUtf8Bytes(task.contentSeed)),
    season: SEASON,
    theme: THEME,
  };
}

module.exports = {
  SEASON,
  THEME,
  TASKS,
  buildTaskParams,
};
