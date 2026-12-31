#!/usr/bin/env node
// runsheet: read one client's Run Sheet and report work on it, for the /runsheet slash command
// (Tom, 2026-12-21; rules in the All Thing sops/sop-runsheet.md). Runs on ripley, where both tokens
// live: ~/.config/lochside-sales/env (SWAPP_PIPE_TOKEN) and ~/.config/swapp/operations.env
// (SWAPP_OPERATIONS_TOKEN). No packages: ripley runs an installed copy (~/.local/share/swapp-run-sheet/).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";

const USAGE = `runsheet [CLIENT]                     one client's list as a table; no client = Everything else
runsheet --json [CLIENT]              the same as JSON
runsheet done      CLIENT REF --summary "what was found, with numbers" [--ref LINK-OR-ID]
runsheet waiting   CLIENT REF --summary "what we wait for from the client"
runsheet needs-tom CLIENT REF --summary "what Tom has to decide or do"
runsheet add       CLIENT "title" [--due YYYY-MM-DD] [--notes "..."] [--agent NAME]
runsheet handled   CLIENT --summary "how we answered them"   clears the client's "Reply to" row
REF is duty:<id> or task:<number>, from the list. Rows with any other ref are read-only.
A "Reply to ..." row clears itself when a text, email or connected call goes back to the client;
use handled only for an answer SWapp cannot see (in person, from another phone).
Options: --by NAME (default sol), --period YYYY-MM-DD (weekly and monthly duties: an older day),
         --moves-to-monthly (needed to finish onboarding-opening-balances; Tom's yes first)`;

const STATUS = { done: "done", waiting: "waiting_client", "needs-tom": "needs_tom" };
const FLAGS = new Set(["json", "moves-to-monthly", "help"]);
const VALUES = new Set(["summary", "ref", "by", "period", "due", "notes", "agent"]);

export function parse(argv) {
  const args = [];
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) args.push(a);
    else if (FLAGS.has(a.slice(2))) opts[a.slice(2)] = true;
    else if (VALUES.has(a.slice(2)) && argv[i + 1] !== undefined) opts[a.slice(2)] = argv[(i += 1)];
    else throw new Error(`Unknown or empty option ${a}\n${USAGE}`);
  }
  return { args, opts };
}

function env(name) {
  if (process.env[name]) return process.env[name];
  for (const file of [".config/lochside-sales/env", ".config/swapp/operations.env"]) {
    let text = "";
    try {
      text = readFileSync(`${homedir()}/${file}`, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && m[1] === name) return m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  throw new Error(`${name} is not set (run this on ripley)`);
}

async function call(token, method, path, body) {
  const res = await fetch(`${env("SWAPP_BASE_URL").replace(/\/$/, "")}${path}`, {
    method,
    headers: { authorization: `Bearer ${env(token)}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status}: ${json.error ?? res.statusText}`);
  return json;
}

const list = (client) => call("SWAPP_PIPE_TOKEN", "GET", `/api/run-sheet/list${client ? `?client=${encodeURIComponent(client)}` : ""}`);

const md = (day) => (day ? day.slice(5).split("-").map(Number).join("/") : "");
const cell = (text) => String(text).replace(/\s+/g, " ").replace(/\|/g, "/").trim();
const PRIORITY = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export function statusOf(row, today) {
  if (row.state === "waiting") return row.ref.startsWith("duty:") ? "Waiting on client" : "Waiting";
  if (row.state === "blocked") return "Agent needs your answer";
  if (row.state === "scheduled") return "Later";
  if (row.state === "overdue") return row.periods.length > 1 ? `Late (${row.periods.length} days open)` : "Late";
  return row.dueOn === today ? "Due today" : "Open";
}

/** The table Tom sees, then what the agent needs to report against each row. */
export function render(sheet) {
  const rows = [...sheet.now, ...sheet.later];
  const yours = sheet.now.filter((r) => r.owner === "you").length;
  const out = [`**${sheet.client?.name ?? "Everything else"}**: ${sheet.now.length} open now, ${yours} need you, ${sheet.later.length} later this month`, ""];
  if (rows.length) {
    out.push("| # | Item | Who | Priority | Due | Status |", "|---|---|---|---|---|---|");
    rows.forEach((r, i) =>
      out.push(`| ${i + 1} | ${cell(r.title)} | ${r.owner === "you" ? "You" : "Claude"} | ${PRIORITY[r.priority]} | ${md(r.dueOn)} | ${statusOf(r, sheet.today)} |`),
    );
    out.push("", "--- for the agent, not for Tom ---");
    rows.forEach((r, i) => {
      const open = r.periods.length > 1 ? `; open days ${r.periods.join(" ")}` : "";
      out.push(`${i + 1}. ${r.ref}${open}${r.sop ? `; SOP ${r.sop}` : ""}${r.note ? `; note: ${cell(r.note).slice(0, 300)}` : ""}`);
    });
  }
  return out.join("\n");
}

/**
 * The due days one report covers. A daily duty is about how things stand, so a check now settles
 * every open day. A weekly or monthly one is a thing that was or was not done that week or month:
 * only the newest open day, or the one named.
 */
export function daysCovered(dutyId, periods, asked) {
  if (asked) {
    if (!periods.includes(asked)) throw new Error(`${dutyId} is not open on ${asked}. Open: ${periods.join(", ")}`);
    return [asked];
  }
  return dutyId.startsWith("daily-") ? periods : periods.slice(-1);
}

async function report(verb, client, ref, opts) {
  if (!opts.summary?.trim()) throw new Error("--summary is required: what was found or done, with the numbers.");
  const sheet = await list(client);
  // A task can be finished before its day; a duty that is not due yet has nothing to report.
  const row = [...sheet.now, ...(ref.startsWith("task:") ? sheet.later : [])].find((r) => r.ref === ref);
  if (!row) throw new Error(`${ref} is not open for ${sheet.client.name}. Run: runsheet "${client}"`);
  const by = opts.by ?? "sol";
  const [type, id] = [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)];
  if (type === "task") {
    const text = `${opts.summary}${opts.ref ? ` (${opts.ref})` : ""}`;
    const task = (body) => call("SWAPP_PIPE_TOKEN", "POST", "/api/run-sheet/tasks", { ...body, number: id, by });
    await task({ op: "note", text: verb === "needs-tom" ? `Needs Tom: ${text}` : text });
    if (verb === "done") await task({ op: "done" });
    else if (verb === "waiting") await task({ op: "move", stage: "waiting" });
    else if (row.state === "waiting") await task({ op: "move", stage: "todo" });
    return `${sheet.client.name}: task #${id} ${verb}`;
  }
  if (type !== "duty") throw new Error(`${ref} is read-only here (it comes from QuickBooks or an offer).`);
  if (!sheet.client.key) throw new Error(`${sheet.client.name} is not on the Operations roster.`);
  if (id === "onboarding-opening-balances" && verb === "done" && !opts["moves-to-monthly"]) {
    throw new Error("This also moves the client to the monthly routine and ends the onboarding record. Get Tom's yes, then add --moves-to-monthly.");
  }
  const days = daysCovered(id, row.periods, opts.period);
  for (const period of days) {
    const hash = createHash("sha256").update(`${opts.summary}|${opts.ref ?? ""}`).digest("hex").slice(0, 12);
    await call("SWAPP_OPERATIONS_TOKEN", "POST", "/api/operations/evidence", {
      brand: "bookkeeping-conroe",
      duty: id,
      client: sheet.client.key,
      // An onboarding step's day comes from the client; the API works it out.
      ...(id.startsWith("onboarding-") ? {} : { period }),
      status: STATUS[verb],
      summary: opts.summary,
      sourceRef: opts.ref ?? "",
      reportedBy: by,
      sourceEventId: `runsheet:${sheet.client.key}:${id}:${period}:${verb}:${new Date().toISOString().slice(0, 13)}:${hash}`,
    });
  }
  const left = row.periods.filter((p) => !days.includes(p));
  return `${sheet.client.name}: ${id} ${verb} for ${days.join(", ")}${left.length ? `. Still open: ${left.join(", ")}` : ""}`;
}

async function add(client, title, opts) {
  const sheet = await list(client);
  const { number } = await call("SWAPP_PIPE_TOKEN", "POST", "/api/run-sheet/tasks", {
    op: "add",
    // The client's name in the title is what files it under that client.
    title: `${sheet.client.name}: ${title}`,
    brand: "bookkeeping-conroe",
    due: opts.due,
    instructions: opts.notes,
    agent: opts.agent,
    tags: ["pane-clients"],
    by: opts.by ?? "sol",
  });
  return `${sheet.client.name}: added task:${number}`;
}

/** We answered the client some way SWapp cannot see; their "Reply to" row clears until they write again. */
async function handled(client, opts) {
  if (!opts.summary) throw new Error(`Say how the client was answered: --summary "..."\n${USAGE}`);
  const { client: name } = await call("SWAPP_PIPE_TOKEN", "POST", "/api/run-sheet/comms", {
    op: "handled",
    brand: "bookkeeping-conroe",
    client,
    summary: opts.summary,
    by: opts.by ?? "sol",
  });
  return `${name}: marked answered (${opts.summary})`;
}

async function main(argv) {
  const { args, opts } = parse(argv);
  if (opts.help) return USAGE;
  const [verb, client, target, ...extra] = args;
  if (verb === "handled") {
    if (!client || target) throw new Error(USAGE);
    return handled(client, opts);
  }
  if (verb in STATUS || verb === "add") {
    if (!client || !target || extra.length) throw new Error(USAGE);
    return verb === "add" ? add(client, target, opts) : report(verb, client, target, opts);
  }
  const sheet = await list(args.join(" "));
  return opts.json ? JSON.stringify(sheet, null, 2) : render(sheet);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).then(console.log, (error) => {
    console.error(`runsheet: ${error.message}`);
    process.exit(1);
  });
}
