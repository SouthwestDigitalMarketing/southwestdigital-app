// Mirror the All Thing's SOPs into SWapp for the Run Sheet (Tom, 2026-12-11).
// Reads ~/vaults/all-thing/sops/sop-*.md on ripley and posts them all to
// POST /api/run-sheet/sops; SOPs deleted from the vault are removed in SWapp.
// The All Thing stays the source of truth; this script never writes to it.
//
// Env (default file ~/.config/lochside-sales/env, the same one `pipe` uses):
//   SWAPP_BASE_URL, SWAPP_PIPE_TOKEN; ALL_THING_DIR overrides the vault path.
// Usage: node scripts/sync-run-sheet-sops.mjs [--dry-run]
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: process.env.SWAPP_ENV_FILE ?? join(homedir(), ".config", "lochside-sales", "env"), quiet: true });

const vault = process.env.ALL_THING_DIR ?? join(homedir(), "vaults", "all-thing");
const dryRun = process.argv.includes("--dry-run");

/** Front matter off; title from the first "# " heading; summary = first paragraph after it. */
export function parseSop(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  const lines = body.split("\n");
  const headingAt = lines.findIndex((line) => /^#\s+/.test(line));
  const title = headingAt >= 0 ? lines[headingAt].replace(/^#\s+/, "").trim() : null;
  const rest = lines.slice(headingAt + 1);
  const paragraph = [];
  for (const line of rest) {
    if (!line.trim()) {
      if (paragraph.length) break;
      continue;
    }
    if (/^(#|\||```|---|>)/.test(line.trim())) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(line.trim());
  }
  return { title, summary: paragraph.join(" ").slice(0, 1000) || null, body };
}

async function main() {
  const dir = join(vault, "sops");
  const names = (await readdir(dir)).filter((name) => /^sop-[a-z0-9._-]+\.md$/.test(name)).sort();
  const sops = [];
  for (const name of names) {
    const text = await readFile(join(dir, name), "utf8");
    const { title, summary, body } = parseSop(text);
    sops.push({
      path: `sops/${name}`,
      title: title ?? name.replace(/\.md$/, ""),
      summary,
      body,
      sha: createHash("sha256").update(text).digest("hex"),
    });
  }
  console.log(`${sops.length} SOPs read from ${dir}`);
  if (dryRun) {
    for (const sop of sops) console.log(`  ${sop.path}  ${sop.title}`);
    return;
  }
  const base = process.env.SWAPP_BASE_URL?.replace(/\/$/, "");
  const token = process.env.SWAPP_PIPE_TOKEN;
  if (!base || !token) throw new Error("SWAPP_BASE_URL and SWAPP_PIPE_TOKEN are required.");
  const response = await fetch(`${base}/api/run-sheet/sops`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ sops, complete: true }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${response.status}: ${result.error ?? "sync failed"}`);
  console.log(`SWapp ${base}: ${result.changed} changed, ${result.removed} removed`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
