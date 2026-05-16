const PASS_THRESHOLD = 65;

const TASK_RULES = {
  1: {
    type: "survey",
    requiresAI: false,
    minWords: 3,
  },
  2: {
    type: "quiz",
    requiresAI: false,
    answer: "A program that runs on a blockchain",
  },
  3: {
    type: "essay",
    requiresAI: true,
    minWords: 25,
    keywords: ["wallet", "private", "key", "seed", "transaction"],
  },
  4: {
    type: "report",
    requiresAI: true,
    minWords: 40,
    keywords: ["smart", "contract", "blockchain", "execute", "immutable"],
  },
  5: {
    type: "assignment",
    requiresAI: true,
    minWords: 12,
    keywords: ["0x", "monad", "transaction", "hash"],
  },
};

function words(answer) {
  return String(answer).trim().split(/\s+/).filter(Boolean);
}

function scoreKeywords(answer, keywords) {
  const lower = String(answer).toLowerCase();
  const hits = keywords.filter((keyword) => lower.includes(keyword)).length;
  return Math.round((hits / keywords.length) * 35);
}

function verifyTask(taskId, answer) {
  const rule = TASK_RULES[Number(taskId)];
  if (!rule) {
    throw new Error("Unknown task");
  }

  const text = String(answer || "").trim();
  if (!text) {
    return {
      score: 0,
      passed: false,
      verdictType: rule.requiresAI ? "ai_fail" : "auto_fail",
      reason: "Empty submission.",
    };
  }

  if (rule.answer) {
    const passed = text === rule.answer;
    return {
      score: passed ? 100 : 30,
      passed,
      verdictType: passed ? "auto" : "auto_fail",
      reason: passed ? "Correct answer." : "Answer does not match the expected option.",
    };
  }

  const wordCount = words(text).length;
  const lengthScore = Math.min(55, Math.round((wordCount / rule.minWords) * 55));
  const keywordScore = rule.keywords ? scoreKeywords(text, rule.keywords) : 35;
  const score = Math.min(100, lengthScore + keywordScore + 10);
  const passed = score >= PASS_THRESHOLD;

  return {
    score,
    passed,
    verdictType: passed ? (rule.requiresAI ? "ai_pass" : "auto") : (rule.requiresAI ? "ai_fail" : "auto_fail"),
    reason: passed
      ? "Submission met the minimum rubric threshold."
      : `Submission scored below ${PASS_THRESHOLD}. Add more detail and key concepts.`,
  };
}

module.exports = {
  PASS_THRESHOLD,
  verifyTask,
};
