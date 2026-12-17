// Keep the Run Sheet prioritized (Tom, 2026-12-13): every 5 minutes, ask SWapp which items changed
// since the agent last judged them (GET /api/run-sheet/judge), have Claude put each in Urgent /
// High / Normal / Low with a one-line reason, and post the calls back (POST /api/run-sheet/priorities).
// Once each morning, --full looks at every item again. Items Tom set himself are never sent and
// never overwritten. Skips the AI when any Claude usage limit is over 80% used, so working agents
// keep their allowance.
//
// Runs on ripley with Tom's Claude account (`claude -p`), minimal prompt (no Claude Code system
// prompt, settings, tools or MCP), so a pass costs about a thousand tokens plus the items.
//
// Env (default file ~/.config/lochside-sales/env, as `pipe`): SWAPP_BASE_URL, SWAPP_PIPE_TOKEN.
// Usage: node scripts/run-sheet-prioritize.mjs [--full] [--dry-run]
// No packages: ripley runs an installed copy (~/.local/share/swapp-run-sheet/).
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

function loadEnv(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

loadEnv(process.env.SWAPP_ENV_FILE ?? join(homedir(), ".config", "lochside-sales", "env"));

const full = process.argv.includes("--full");
const dryRun = process.argv.includes("--dry-run");
const BATCH = 40;
const USAGE_CEILING = 0.8;
const CLAUDE = process.env.CLAUDE_BIN ?? join(homedir(), ".local", "bin", "claude");

/** The most-used Claude limit right now (0-1), from what Omarchy already collects; 0 if unknown. */
export function claudeUsage(now = new Date()) {
  try {
    const data = JSON.parse(readFileSync(join(homedir(), ".local/state/omarchy/agents/usage/claude.json"), "utf8"));
    let worst = 0;
    for (const limit of data.limits ?? []) {
      if (typeof limit.percent !== "number" || !limit.resetsAt) continue;
      if (new Date(limit.resetsAt) <= now) continue;
      worst = Math.max(worst, limit.percent > 1 ? limit.percent / 100 : limit.percent);
    }
    return worst;
  } catch {
    return 0;
  }
}

const SYSTEM = `You prioritize the to-do list of a one-person bookkeeping firm (Bookkeeping Conroe, Texas; owner Tom).
Put each item in exactly one group and give a short plain-words reason (under 120 characters).
- urgent: act today. Legal or government trouble, money or a client at real risk, a deadline today or tomorrow, someone blocked waiting on Tom.
- high: this week. Money owed to the firm, a client waiting, a deadline within days, revenue at stake (offers expiring).
- normal: routine work with no pressing deadline.
- low: personal errands, nice-to-haves, nothing riding on it.
Use the due date, how late it is, the notes, and who it is for. Items marked "Needs you" wait on Tom. Long-overdue items are not automatically urgent: judge what is at stake. Return JSON only.`;

const SCHEMA = {
  type: "object",
  properties: {
    judgments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          target: { type: "string" },
          priority: { type: "string", enum: ["urgent", "high", "normal", "low"] },
          reason: { type: "string" },
        },
        required: ["target", "priority", "reason"],
      },
    },
  },
  required: ["judgments"],
};

function describe(item) {
  return {
    target: item.target,
    title: item.title,
    for: item.who,
    kind: item.source,
    state: item.state,
    whoDoesIt: item.owner === "you" ? "Needs you" : "An agent",
    due: item.dueOn,
    since: item.since,
    sop: item.sop,
    notes: item.notes,
    nowIn: item.current.priority,
  };
}

async function ask(today, items, context) {
  const prompt = `Today is ${today}.\n\nThe whole list, for comparison (title, for, due, current group):\n${context
    .map((c) => `- ${c.title}${c.who ? ` (${c.who})` : ""}${c.dueOn ? `, due ${c.dueOn}` : ""}: ${c.priority}`)
    .join("\n")}\n\nJudge these items (one judgment per target, same target strings):\n${JSON.stringify(items.map(describe), null, 1)}`;
  const { stdout } = await run(
    CLAUDE,
    [
      "-p",
      prompt,
      "--model",
      "sonnet",
      "--output-format",
      "json",
      "--tools",
      "",
      "--no-session-persistence",
      "--system-prompt",
      SYSTEM,
      "--setting-sources",
      "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--json-schema",
      JSON.stringify(SCHEMA),
    ],
    { timeout: 300_000, maxBuffer: 16 * 1024 * 1024, cwd: homedir() },
  );
  const out = JSON.parse(stdout);
  if (out.is_error) throw new Error(`claude: ${out.result ?? out.subtype}`);
  return out.structured_output?.judgments ?? [];
}

async function main() {
  const base = process.env.SWAPP_BASE_URL?.replace(/\/$/, "");
  const token = process.env.SWAPP_PIPE_TOKEN;
  if (!base || !token) throw new Error("SWAPP_BASE_URL and SWAPP_PIPE_TOKEN are required.");
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

  const response = await fetch(`${base}/api/run-sheet/judge${full ? "?full=1" : ""}`, { headers });
  const list = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`judge ${response.status}: ${list.error ?? "failed"}`);
  if (list.judge.length === 0) {
    console.log(`${base}: nothing changed (${list.context.length} items)`);
    return;
  }
  const usage = claudeUsage();
  if (usage > USAGE_CEILING) {
    console.log(`${list.judge.length} items need a look, but Claude usage is at ${Math.round(usage * 100)}%; skipping the AI.`);
    return;
  }

  const byTarget = new Map(list.judge.map((item) => [item.target, item]));
  const judgments = [];
  for (let i = 0; i < list.judge.length; i += BATCH) {
    const batch = list.judge.slice(i, i + BATCH);
    for (const j of await ask(list.today, batch, list.context)) {
      const item = byTarget.get(j.target);
      if (!item) continue; // the model named something we did not ask about
      judgments.push({ target: j.target, priority: j.priority, reason: j.reason, fingerprint: item.fingerprint });
    }
  }
  if (dryRun) {
    for (const j of judgments) console.log(`${j.priority.padEnd(6)} ${byTarget.get(j.target).title} — ${j.reason}`);
    return;
  }
  const saved = await fetch(`${base}/api/run-sheet/priorities`, { method: "POST", headers, body: JSON.stringify({ judgments }) });
  const result = await saved.json().catch(() => ({}));
  if (!saved.ok) throw new Error(`priorities ${saved.status}: ${result.error ?? "failed"}`);
  console.log(
    `${base}: judged ${judgments.length} of ${list.judge.length}${full ? " (full pass)" : ""}; ${result.changed} moved, ${result.skipped} left to Tom`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
