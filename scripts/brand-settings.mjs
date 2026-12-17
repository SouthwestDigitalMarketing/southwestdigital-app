#!/usr/bin/env node
// The agents' door to our own brands' look-and-contact settings (Tom, 2026-12-17), via SWapp's
// /api/agent/brand-settings with ripley's pipe token. Every change is audited in SWapp.
//
//   node scripts/brand-settings.mjs show real-estate-bookkeeper
//   node scripts/brand-settings.mjs set real-estate-bookkeeper logoUrl=https://... --reason "why" --agent johnny [--dry-run]
//
// Brands: real-estate-bookkeeper, bookkeeping-conroe. Settings: logoUrl, logoDarkUrl, logoMarkUrl, logoMarkDarkUrl,
// logoAlt, lightColor, darkColor, accentColor, accentForegroundColor, backgroundColor, foregroundColor, supportEmail,
// mode. Value "null" clears an optional one.
// Env (default file ~/.config/lochside-sales/env, the same one `pipe` uses): SWAPP_BASE_URL, SWAPP_PIPE_TOKEN.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function loadEnv(file) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}
loadEnv(process.env.SWAPP_ENV_FILE ?? join(homedir(), ".config", "lochside-sales", "env"));

const base = (process.env.SWAPP_BASE_URL ?? "").replace(/\/$/, "");
const token = process.env.SWAPP_PIPE_TOKEN ?? "";
if (!base || !token) {
  console.error("brand-settings: SWAPP_BASE_URL and SWAPP_PIPE_TOKEN are needed (~/.config/lochside-sales/env).");
  process.exit(2);
}

const [command, brand, ...rest] = process.argv.slice(2);
const flag = (name) => {
  const at = rest.indexOf(name);
  return at >= 0 ? rest[at + 1] : undefined;
};
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

if (command === "show" && brand) {
  const response = await fetch(`${base}/api/agent/brand-settings?brand=${encodeURIComponent(brand)}`, { headers });
  console.log(JSON.stringify(await response.json(), null, 2));
  process.exit(response.ok ? 0 : 1);
}
if (command === "set" && brand) {
  const set = {};
  for (const pair of rest.filter((arg, at) => arg.includes("=") && !["--reason", "--agent"].includes(rest[at - 1]))) {
    const [key, ...value] = pair.split("=");
    set[key] = value.join("=") === "null" ? null : value.join("=");
  }
  const body = { brand, set, reason: flag("--reason") ?? "", agent: flag("--agent") ?? "", dryRun: rest.includes("--dry-run") };
  const response = await fetch(`${base}/api/agent/brand-settings`, { method: "POST", headers, body: JSON.stringify(body) });
  console.log(JSON.stringify(await response.json(), null, 2));
  process.exit(response.ok ? 0 : 1);
}
console.error("usage: brand-settings.mjs show <brand> | set <brand> key=value ... --reason \"why\" --agent <name> [--dry-run]");
process.exit(2);
