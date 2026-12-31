/**
 * Run Sheet (Tom, 2026-12-10): one scrolling list of everything to do this
 * month. "Now" holds what is due, overdue, undated or being worked on; "Later
 * this month" holds the rest, grouped by day. Every row says whether an agent
 * does it (Auto) or it waits on Tom (Needs you), and shows Claude's working star when
 * a working agent maps to it.
 *
 * Pure: the loaders (load.ts, agents.ts) gather the sources; this file turns
 * them into rows. Dates are firm-local (America/Chicago) "YYYY-MM-DD" keys.
 */

import type { Pane } from "./panes";

export type RunSource = "task" | "duty" | "offer" | "invoice" | "isuzu" | "agent" | "comms";

/** Priority groups, highest first (Tom, 2026-12-13). Within a group the oldest item comes first. */
export const PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && (PRIORITIES as readonly string[]).includes(value);
}
export type RunOwner = "auto" | "you";
export type RunState = "overdue" | "due" | "waiting" | "blocked" | "scheduled";

/** Agent kinds we name (in tooltips); anything else falls back to "other". */
export const AGENT_KINDS = ["claude", "codex", "grok", "muse", "other"] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];
export const AGENT_LABEL: Record<AgentKind, string> = {
  claude: "Claude",
  codex: "Codex",
  grok: "Grok",
  muse: "Muse",
  other: "Agent",
};

export type AgentOnRow = {
  kind: AgentKind;
  /** Lead or pane name, e.g. "ummon", else the agent CLI. */
  name: string;
  status: "working" | "blocked" | "idle";
  title: string;
  paneId: string;
};

export type RunItem = {
  /** URL-safe, stable across reloads: the details page looks a row up by it. */
  id: string;
  source: RunSource;
  title: string;
  /** Client, company or brand the item is for. */
  who: string | null;
  owner: RunOwner;
  /** Who does it, in words ("Kassad", "Agent drafts, Tom approves"). */
  ownerDetail: string | null;
  dueOn: string | null;
  state: RunState;
  /** The Run Sheet details page, where the SOP and the Trust button are. */
  href: string;
  /** The item's own page elsewhere in SWapp (Operations, the offer), if any. */
  sourceHref: string | null;
  /** Which kind of work this is ("duty:monthly-close"); trust and the SOP link hang off it. Null for agent rows. */
  kind: string | null;
  /** Clients or everything else; null until assignPanes reads the title (panes.ts). */
  pane: Pane | null;
  /** The clients it is for, for the Clients filter; each with its own oldest due day on a grouped duty row. */
  clients: Array<{
    name: string;
    dueOn: string | null;
    /** Duty rows: this client's open due days, oldest first, and the newest report on them. */
    periods?: string[];
    note?: string | null;
  }>;
  /** The SOP that says how to do it, once linked. */
  sop: { path: string; title: string } | null;
  /** Tom trusts an agent to do this kind of item by its SOP (Tom, 2026-12-11). */
  trusted: boolean;
  /** Tom's priority group for this kind of item; "normal" unless he set one (big-three tasks start "urgent"). */
  priority: Priority;
  /** How old the item is, for ordering within a group: its (oldest) due day, else the day it was created. */
  since: string | null;
  /** Who put it in its group: Tom (locked), the prioritizing agent, the no-AI rules, or the default. */
  prioritySetBy: "tom" | "agent" | "rules" | "default";
  /** Why, in one line (the agent's or the rule's words); "" when Tom set it or by default. */
  priorityReason: string;
  /** The agent moved it up or down in the last day. */
  priorityMoved: "up" | "down" | null;
  /** Longer text for the details page. */
  detail: string | null;
  agent: AgentOnRow | null;
};

/** A day in "Later" can carry a name: Reminder Day, an offer that expires. */
export type DayMark = { date: string; label: string };

export type RunSheet = {
  today: string;
  monthStart: string;
  monthEnd: string;
  now: RunItem[];
  /** Now, split for display: live agents that match no item first, then each priority group in order. */
  nowGroups: Array<{ key: Priority | "agents"; items: RunItem[] }>;
  later: Array<{ date: string; marks: string[]; items: RunItem[] }>;
  counts: {
    now: number;
    auto: number;
    you: number;
    working: number;
    later: number;
    /** Rows with an SOP linked, and rows whose kind Tom trusts. */
    withSop: number;
    trusted: number;
  };
  /** False when this server cannot see Herdr (e.g. production on Vercel). */
  agentsVisible: boolean;
};

export function monthBounds(today: string): { monthStart: string; monthEnd: string } {
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { monthStart: `${y}-${mm}-01`, monthEnd: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Highest priority first; then oldest first (no date last); then by title so the order holds still. */
export function byPriorityThenAge(a: RunItem, b: RunItem): number {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    (a.since ?? "9999").localeCompare(b.since ?? "9999") ||
    a.title.localeCompare(b.title)
  );
}

const STOP = new Set(
  "the a an and or of for to in on at with from by is it this that my our your be as up out new run sheet page swapp pane task tasks agent session check finish fix add make work".split(
    " ",
  ),
);

/** Lower-case words of 3+ letters that say what a line is about. */
export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );
}

/** True when two lines plainly name the same job: two shared keywords, or all of a short title's. */
export function sameJob(rowTitle: string, agentText: string): boolean {
  const a = keywords(rowTitle);
  const b = keywords(agentText);
  if (a.size === 0 || b.size === 0) return false;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared >= 2 || (shared >= 1 && shared === a.size);
}

export type LiveAgent = AgentOnRow & {
  /** The pane's own words plus any live board `now` note from its lead. */
  about: string;
};

/**
 * Puts the agents on the rows. A working or blocked agent whose words match a
 * row lights that row; one that matches nothing becomes its own row in Now, so
 * every running agent is on the sheet. Idle agents only light a matching row.
 */
export function attachAgents(items: RunItem[], agents: LiveAgent[]): RunItem[] {
  const out = items.map((item) => ({ ...item }));
  for (const agent of agents) {
    const { about, ...onRow } = agent;
    const match = out.find((item) => !item.agent && item.source !== "agent" && sameJob(item.title, about));
    if (match) {
      match.agent = onRow;
      if (agent.status === "blocked") match.owner = "you";
      continue;
    }
    if (agent.status === "idle") continue;
    out.push({
      id: `agent-${encodeId(agent.paneId)}`,
      source: "agent",
      title: agent.title || `${agent.name} at work`,
      who: agent.name,
      owner: agent.status === "blocked" ? "you" : "auto",
      ownerDetail: agent.status === "blocked" ? "Agent is waiting for your answer" : agent.name,
      dueOn: null,
      state: agent.status === "blocked" ? "blocked" : "due",
      href: `/run-sheet/agent-${encodeId(agent.paneId)}`,
      sourceHref: null,
      kind: null,
      pane: null,
      clients: [],
      sop: null,
      trusted: false,
      priority: "normal",
      since: null,
      prioritySetBy: "default",
      priorityReason: "",
      priorityMoved: null,
      detail: about,
      agent: onRow,
    });
  }
  return out;
}

export function encodeId(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, (c) => `.${c.charCodeAt(0).toString(16)}`);
}

/**
 * Splits rows into Now and Later this month. Now: live agents with no item of
 * their own on top, then priority groups, oldest first inside each. Later: by
 * day, highest priority first inside each day. Rows past this month are dropped.
 */
export function arrange(input: {
  today: string;
  items: RunItem[];
  marks: DayMark[];
  agentsVisible: boolean;
}): RunSheet {
  const { today } = input;
  const { monthStart, monthEnd } = monthBounds(today);
  const now: RunItem[] = [];
  const laterByDay = new Map<string, RunItem[]>();
  for (const item of input.items) {
    const working = item.agent && item.agent.status !== "idle";
    if (!item.dueOn || item.dueOn <= today || working) {
      now.push(item);
    } else if (item.dueOn <= monthEnd) {
      laterByDay.set(item.dueOn, [...(laterByDay.get(item.dueOn) ?? []), item]);
    }
  }
  const agents = now.filter((i) => i.source === "agent").sort((a, b) => a.title.localeCompare(b.title));
  const rest = now.filter((i) => i.source !== "agent").sort(byPriorityThenAge);
  const nowGroups: RunSheet["nowGroups"] = [
    { key: "agents" as const, items: agents },
    ...PRIORITIES.map((key) => ({ key, items: rest.filter((i) => i.priority === key) })),
    // Every priority group shows, even empty, so the order is plain (Tom, 2026-12-13).
  ].filter((group) => group.key !== "agents" || group.items.length > 0);
  now.splice(0, now.length, ...agents, ...rest);
  const markDays = input.marks.filter((m) => m.date > today && m.date <= monthEnd);
  const days = new Set([...laterByDay.keys(), ...markDays.map((m) => m.date)]);
  const later = [...days].sort().map((date) => ({
    date,
    marks: [...new Set(markDays.filter((m) => m.date === date).map((m) => m.label))],
    items: (laterByDay.get(date) ?? []).sort(byPriorityThenAge),
  }));
  const all = [...now, ...later.flatMap((d) => d.items)];
  return {
    today,
    monthStart,
    monthEnd,
    now,
    nowGroups,
    later,
    counts: {
      now: now.length,
      auto: all.filter((i) => i.owner === "auto").length,
      you: all.filter((i) => i.owner === "you").length,
      working: all.filter((i) => i.agent?.status === "working").length,
      later: all.length - now.length,
      withSop: all.filter((i) => i.sop).length,
      trusted: all.filter((i) => i.trusted).length,
    },
    agentsVisible: input.agentsVisible,
  };
}

/** "agent", "codex", "Kassad" ... -> the agent kind. */
export function agentKind(raw: string | null | undefined): AgentKind {
  const value = (raw ?? "").toLowerCase();
  if (value.includes("claude")) return "claude";
  if (value.includes("codex") || value.includes("gpt") || value.includes("openai")) return "codex";
  if (value.includes("grok")) return "grok";
  if (value.includes("muse")) return "muse";
  return "other";
}
