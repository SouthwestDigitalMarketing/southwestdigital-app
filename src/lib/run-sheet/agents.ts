import "server-only";

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AGENT_LABEL, agentKind, type LiveAgent } from "./build";

/**
 * Live agents for the Run Sheet, read where the agents run: `herdr agent list`
 * (each pane's agent CLI, status and title) and the board's live `now` notes
 * (~/controllers/bridge.jsonl). Both exist only on ripley; anywhere else
 * (production on Vercel) this returns visible: false and the sheet says so.
 */

const run = promisify(execFile);

type HerdrAgent = {
  agent?: string;
  agent_status?: string;
  name?: string;
  pane_id?: string;
  terminal_title_stripped?: string;
  workspace_id?: string;
};

type BoardRecord = { kind?: string; from?: string; subject?: string; body?: string; ts?: string };

/** How old a board `now` note may be and still describe live work. */
const NOW_NOTE_HOURS = 24;

export function parseHerdr(stdout: string): HerdrAgent[] {
  const parsed = JSON.parse(stdout) as { result?: { agents?: HerdrAgent[] } };
  return parsed.result?.agents ?? [];
}

export function statusOf(raw: string | undefined): LiveAgent["status"] {
  const value = (raw ?? "").toLowerCase();
  if (value === "working" || value === "busy" || value === "running") return "working";
  if (["blocked", "waiting", "needs_input", "permission", "attention"].includes(value)) return "blocked";
  return "idle";
}

/** Each lead's newest `now` note from the last day that no `now-done` / `done` has closed. */
export function liveNowNotes(lines: string[], now: Date): Map<string, string> {
  const live = new Map<string, string>();
  const cutoff = now.getTime() - NOW_NOTE_HOURS * 3_600_000;
  for (const line of lines) {
    let record: BoardRecord;
    try {
      record = JSON.parse(line) as BoardRecord;
    } catch {
      continue;
    }
    const from = record.from?.toLowerCase();
    if (!from || !record.ts || Date.parse(record.ts) < cutoff) continue;
    if (record.kind === "now") live.set(from, `${record.subject ?? ""} ${record.body ?? ""}`.trim());
    else if (record.kind === "now-done" || record.kind === "done") live.delete(from);
  }
  return live;
}

export function toLiveAgents(agents: HerdrAgent[], notes: Map<string, string>): LiveAgent[] {
  return agents
    .filter((a) => a.pane_id)
    .map((a) => {
      const kind = agentKind(a.agent ?? a.name);
      // Named panes are leads ("ummon"); an unnamed one is called by its CLI.
      const name = a.name ?? AGENT_LABEL[kind];
      const title = a.terminal_title_stripped?.trim() ?? "";
      const note = notes.get(name.toLowerCase()) ?? "";
      return {
        kind,
        name,
        status: statusOf(a.agent_status),
        title,
        paneId: a.pane_id as string,
        about: [title, note].filter(Boolean).join(" · "),
      };
    });
}

export async function loadLiveAgents(now: Date): Promise<{ visible: boolean; agents: LiveAgent[] }> {
  let herdr: HerdrAgent[];
  try {
    const { stdout } = await run("herdr", ["agent", "list"], { timeout: 4000, maxBuffer: 4 * 1024 * 1024 });
    herdr = parseHerdr(stdout);
  } catch {
    return { visible: false, agents: [] };
  }
  let lines: string[] = [];
  try {
    const path = process.env.RUN_SHEET_BOARD_FILE ?? join(homedir(), "controllers", "bridge.jsonl");
    // The board only grows; its last few hundred records cover the last day.
    lines = (await readFile(path, "utf8")).trimEnd().split("\n").slice(-600);
  } catch {
    // No board on this host: panes alone still say who is working.
  }
  return { visible: true, agents: toLiveAgents(herdr, liveNowNotes(lines, now)) };
}
