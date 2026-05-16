const PASS_THRESHOLD = 65;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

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

function buildGeminiPrompt(taskId, rule, answer) {
  return [
    "You are the official AI verifier for Tyeso's Web3 education platform.",
    "Score the participant submission against the task rubric.",
    "Return only valid JSON with this exact shape:",
    '{"score":75,"passed":true,"reason":"short reason"}',
    "",
    `Task ID: ${taskId}`,
    `Task type: ${rule.type}`,
    `Pass threshold: ${PASS_THRESHOLD}/100`,
    `Minimum useful length: ${rule.minWords} words`,
    `Important concepts: ${(rule.keywords || []).join(", ")}`,
    "",
    "Scoring rules:",
    "- 0-40: missing, irrelevant, copied, or unsafe.",
    "- 41-64: partially correct but too shallow to pass.",
    "- 65-84: correct enough, clear, and relevant.",
    "- 85-100: strong explanation with useful details/examples.",
    "- Do not pass empty, spammy, or unrelated answers.",
    "- For task 5, accept a plausible transaction hash/reflection but mention if visual proof still needs admin review.",
    "",
    "Participant submission:",
    answer,
  ].join("\n");
}

function parseGeminiJson(text) {
  const trimmed = String(text || "").trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1].trim() : trimmed;
  const jsonText = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  const parsed = JSON.parse(jsonText);
  const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score))));
  if (!Number.isFinite(score)) {
    throw new Error("Gemini returned an invalid score");
  }

  return {
    score,
    passed: Boolean(parsed.passed) && score >= PASS_THRESHOLD,
    reason: String(parsed.reason || "Gemini completed verification.").slice(0, 280),
  };
}

async function verifyTaskWithGemini(taskId, answer) {
  const rule = TASK_RULES[Number(taskId)];
  if (!rule) {
    throw new Error("Unknown task");
  }

  if (!rule.requiresAI) {
    return verifyTask(taskId, answer);
  }

  if (!process.env.GEMINI_API_KEY) {
    return {
      ...verifyTask(taskId, answer),
      reason: "Gemini API key missing, used local rubric fallback.",
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildGeminiPrompt(taskId, rule, answer) }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    return {
      ...verifyTask(taskId, answer),
      reason: `Gemini unavailable, used local rubric fallback. ${detail.slice(0, 120)}`,
    };
  }

  const payload = await response.json();
  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("\n");
  const result = parseGeminiJson(text);

  return {
    ...result,
    verdictType: result.passed ? "ai_pass" : "ai_fail",
  };
}

module.exports = {
  PASS_THRESHOLD,
  verifyTask,
  verifyTaskWithGemini,
};
