import { access, writeFile } from "node:fs/promises";
import path from "node:path";

const BATCH = /^[A-Za-z0-9-]{1,60}$/;

/** On ripley, leave the same .finish.json the send app writes so the inbox run starts the build. */
export async function writeLocalFinish(batch: string, note: string): Promise<boolean> {
  const inbox = process.env.PHONE_INTAKE_INBOX ?? "";
  if (!inbox || !BATCH.test(batch)) return false;
  const folder = path.join(inbox, "done", batch);
  try {
    await access(folder);
  } catch {
    return false;
  }
  await writeFile(
    path.join(folder, ".finish.json"),
    JSON.stringify({ note: note.slice(0, 50000), at: Math.floor(Date.now() / 1000) }),
  );
  return true;
}

/** On ripley, leave .thumbnail.json so the review timer remakes the picture without waiting on the next poll. */
export async function writeLocalThumbnail(batch: string, text: string): Promise<boolean> {
  const inbox = process.env.PHONE_INTAKE_INBOX ?? "";
  const wording = text.trim().slice(0, 60);
  if (!inbox || !BATCH.test(batch) || !wording) return false;
  const folder = path.join(inbox, "done", batch);
  try {
    await access(folder);
  } catch {
    return false;
  }
  await writeFile(
    path.join(folder, ".thumbnail.json"),
    JSON.stringify({ text: wording, at: Math.floor(Date.now() / 1000) }),
  );
  return true;
}

/** On ripley, leave .teaser.json so the review timer splices a new open without waiting on the next poll. */
export async function writeLocalTeaser(
  batch: string,
  request: { wanted: false } | { wanted: true; start?: number; end?: number },
): Promise<boolean> {
  const inbox = process.env.PHONE_INTAKE_INBOX ?? "";
  if (!inbox || !BATCH.test(batch)) return false;
  const folder = path.join(inbox, "done", batch);
  try {
    await access(folder);
  } catch {
    return false;
  }
  await writeFile(path.join(folder, ".teaser.json"), JSON.stringify({ ...request, at: Math.floor(Date.now() / 1000) }));
  return true;
}

/** On ripley, leave .title-screen.json so the review timer recuts with the approved open. */
export async function writeLocalTitleScreen(batch: string): Promise<boolean> {
  const inbox = process.env.PHONE_INTAKE_INBOX ?? "";
  if (!inbox || !BATCH.test(batch)) return false;
  const folder = path.join(inbox, "done", batch);
  try {
    await access(folder);
  } catch {
    return false;
  }
  await writeFile(
    path.join(folder, ".title-screen.json"),
    JSON.stringify({ approved: true, at: Math.floor(Date.now() / 1000) }),
  );
  return true;
}

/** On ripley, leave .visibility.json so the review timer flips YouTube privacy. */
export async function writeLocalVisibility(batch: string, visibility: "private" | "unlisted" | "public"): Promise<boolean> {
  const inbox = process.env.PHONE_INTAKE_INBOX ?? "";
  if (!inbox || !BATCH.test(batch)) return false;
  const folder = path.join(inbox, "done", batch);
  try {
    await access(folder);
  } catch {
    return false;
  }
  await writeFile(
    path.join(folder, ".visibility.json"),
    JSON.stringify({ visibility, at: Math.floor(Date.now() / 1000) }),
  );
  return true;
}
