import "server-only";

import { prisma } from "@/lib/prisma";
import {
  BILLING_TIMERS_BRAND_SLUG,
  LATE_FEE_GRACE_DAYS,
  REMINDER_DAY_OF_MONTH,
} from "@/lib/dashboard/billing-timers";
import { loadBoard } from "@/lib/operations/api";
import { PLAYBOOK, dutiesDueOn, type Duty } from "@/lib/operations/playbook";
import { firmDateKey, firmInstant, type BoardItem, type DutyState } from "@/lib/operations/schedule";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { ISUZU_KEY, KIND_PATH, nextDue as vehicleDue, onRunSheet, runSheetTitle, type VehicleKind } from "@/lib/vehicle/isuzu";
import { loadLiveAgents } from "./agents";
import { linkKinds } from "./kinds";
import { commsRunRows } from "./commsStore";
import { assignPanes, knownClients, paneFromTags } from "./panes";
import { applyPriorities, type PriorityRow } from "./priority";
import { loadKinds, loadSopIndex } from "./sops";
import {
  arrange,
  attachAgents,
  encodeId,
  monthBounds,
  type DayMark,
  type RunItem,
  type RunOwner,
  type RunSheet,
  type RunState,
} from "./build";

/**
 * Gathers the Run Sheet's sources. Read-only: nothing here writes.
 *
 * - Front Desk tasks (PipeTask, sent by `pipe`), open ones.
 * - Operations duties (playbook + evidence): open ones now, monthly and weekly ones later this month.
 * - Offers (Quote) that expire this month, still open.
 * - Unpaid invoices (CustomerArSnapshot) due by month end.
 * - The Isuzu: open repairs, planned upgrades, maintenance due soon, as one broad line each
 *   (Tom, 2026-12-13); the details stay in the Isuzu tab.
 * - Clients waiting on a reply: unanswered calls, texts, voicemails and emails, one Urgent row
 *   per client (Tom, 2026-12-31); see comms.ts.
 * - Live agents (Herdr + board) on ripley; see agents.ts.
 * - Each row's SOP and Tom's trust, by kind; see kinds.ts and sops.ts.
 *
 * A platform operator (Tom) sees every brand; anyone else sees the active brand.
 */

type Scope = { id: string; name: string; slug: string };

const CLOSED_OFFER = ["accepted", "completed", "archived", "declined", "expired", "replaced"];

export async function loadRunSheet(input: {
  brand: Scope;
  isPlatformOperator: boolean;
  /** The viewer; Isuzu rows sit behind row-level security and are read in each brand's context as them. */
  actorUserId: string;
  now?: Date;
}): Promise<RunSheet> {
  const now = input.now ?? new Date();
  const today = firmDateKey(now);
  const { monthStart, monthEnd } = monthBounds(today);
  const brands: Scope[] = input.isPlatformOperator
    ? await prisma.brand.findMany({ where: { deletedAt: null }, select: { id: true, name: true, slug: true } })
    : [input.brand];
  const brandIds = brands.map((b) => b.id);
  const brandName = new Map(brands.map((b) => [b.id, b.name]));

  const [tasks, duties, offers, invoices, isuzu, comms, live, kinds, sops, priorityRows, clients] = await Promise.all([
    taskRows(brandIds, brandName, today),
    dutyRows(brands, now, today, monthEnd),
    offerRows(brandIds, today, monthEnd),
    invoiceRows(brandIds, today, monthEnd),
    isuzuRows(brandIds, input.actorUserId, now, today),
    commsRunRows(brandIds, input.actorUserId, now, today),
    loadLiveAgents(now),
    loadKinds(),
    loadSopIndex(),
    loadPriorityRows(),
    clientNames(brandIds),
  ]);

  const marks: DayMark[] = [...offers.marks];
  if (brands.some((b) => b.slug === BILLING_TIMERS_BRAND_SLUG)) {
    const ym = monthStart.slice(0, 8);
    marks.push(
      { date: `${ym}${String(LATE_FEE_GRACE_DAYS + 1).padStart(2, "0")}`, label: "Late fees" },
      { date: `${ym}${REMINDER_DAY_OF_MONTH}`, label: "Reminder Day" },
    );
  }

  const items = applyPriorities(
    linkKinds(attachAgents([...comms, ...tasks, ...duties, ...offers.items, ...invoices, ...isuzu], live.agents), kinds, sops),
    priorityRows,
    new Map([...kinds].map(([key, state]) => [key, state.priority])),
    today,
    now,
  );
  return arrange({ today, items: assignPanes(items, clients), marks, agentsVisible: live.visible });
}

/** One row by id, for the details page. */
export async function loadRunItem(input: Parameters<typeof loadRunSheet>[0] & { id: string }) {
  const sheet = await loadRunSheet(input);
  const item = [...sheet.now, ...sheet.later.flatMap((d) => d.items)].find((i) => i.id === input.id) ?? null;
  return { sheet, item };
}

export async function loadPriorityRows(): Promise<Map<string, PriorityRow>> {
  const rows = await prisma.runSheetPriority.findMany({
    select: { target: true, priority: true, setBy: true, reason: true, fingerprint: true, changedAt: true, previous: true },
  });
  return new Map(rows.map((r) => [r.target, r]));
}

/** Everyone we work for: clients on Operations, and anyone we have invoiced. */
export async function clientNames(brandIds: string[]): Promise<string[]> {
  const [operations, invoiced] = await Promise.all([
    prisma.operationsClient.findMany({ where: { brandId: { in: brandIds } }, select: { name: true } }),
    prisma.customerArSnapshot.findMany({
      where: { brandId: { in: brandIds } },
      distinct: ["customerName"],
      select: { customerName: true },
    }),
  ]);
  return knownClients(operations.map((c) => c.name), invoiced.map((c) => c.customerName));
}

function dueState(dueOn: string | null, today: string): RunState {
  if (!dueOn) return "due";
  return dueOn < today ? "overdue" : dueOn === today ? "due" : "scheduled";
}

async function taskRows(brandIds: string[], brandName: Map<string, string>, today: string): Promise<RunItem[]> {
  const rows = await prisma.pipeTask.findMany({
    where: { brandId: { in: brandIds }, stage: { not: "archived" } },
    include: { notes: { orderBy: { notedAt: "desc" }, take: 3 }, tags: { select: { label: true } } },
    take: 300,
  });
  return rows.map((t) => {
    const dueOn = /^\d{4}-\d{2}-\d{2}$/.test(t.nextDue ?? "") ? t.nextDue : null;
    const owner: RunOwner = t.ownerKind === "agent" ? "auto" : "you";
    const waiting = t.stage === "waiting" || t.stage === "blocked";
    return {
      id: `task-${t.id}`,
      source: "task",
      title: t.title,
      who: brandName.get(t.brandId) ?? null,
      owner,
      ownerDetail: t.ownerName ?? (owner === "you" ? "Tom" : null),
      dueOn,
      state: waiting ? "waiting" : dueState(dueOn, today),
      href: `/run-sheet/task-${t.id}`,
      sourceHref: null,
      kind: `task:${t.pipeId}`,
      pane: paneFromTags(t.tags.map((tag) => tag.label)),
      clients: [],
      sop: null,
      trusted: false,
      // Tom's pipe "big three" are his top tasks of the day.
      priority: t.stage === "big3" ? "urgent" : "normal",
      since: dueOn ?? firmDateKey(t.createdAt),
      prioritySetBy: "default",
      priorityReason: "",
      priorityMoved: null,
      detail:
        [t.instructions, ...t.notes.map((n) => `${firmDateKey(n.notedAt)}: ${n.body}`)].filter(Boolean).join("\n\n") ||
        null,
      agent: null,
    } satisfies RunItem;
  });
}

/** Tom does it, or an agent's work waits on him. */
function dutyOwner(duty: Duty, state?: DutyState): RunOwner {
  if (state === "needs_tom") return "you";
  return /^tom\b/i.test(duty.owner) ? "you" : "auto";
}

const DUTY_STATE: Record<Exclude<DutyState, "done">, RunState> = {
  failed: "overdue",
  overdue: "overdue",
  needs_tom: "due",
  waiting_client: "waiting",
  due: "due",
};

async function dutyRows(brands: Scope[], now: Date, today: string, monthEnd: string): Promise<RunItem[]> {
  const enrolled = await prisma.operationsClient.groupBy({
    by: ["brandId"],
    where: { brandId: { in: brands.map((b) => b.id) }, active: true },
  });
  const rows: RunItem[] = [];
  const page = (id: string) => `/run-sheet/${id}`;
  for (const brand of brands.filter((b) => enrolled.some((e) => e.brandId === b.id))) {
    const { items, clients: boardClients } = await loadBoard(brand.id, now);
    // One row per duty and state, as on Operations: 8 clients' bank feeds read as one line.
    const groups = new Map<string, BoardItem[]>();
    for (const item of items) {
      if (item.state === "done") continue;
      const key = `${item.duty.id}|${item.state}`;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const [key, group] of groups) {
      const [first] = group;
      const state = first.state as Exclude<DutyState, "done">;
      const clients = new Set(group.map((i) => i.client?.name ?? "Firm-wide"));
      const oldest = group.map((i) => i.period).sort()[0];
      const id = `duty-${encodeId(`${brand.slug}|${key}`)}`;
      rows.push({
        id,
        source: "duty",
        title: first.duty.title,
        who: first.client ? (clients.size === 1 ? [...clients][0] : `${clients.size} clients`) : brand.name,
        owner: dutyOwner(first.duty, state),
        ownerDetail: first.duty.owner,
        dueOn: oldest,
        state: DUTY_STATE[state],
        href: page(id),
        sourceHref: "/operations",
        kind: `duty:${first.duty.id}`,
        pane: first.duty.scope === "client" ? "clients" : "other",
        clients: first.client
          ? [...clients].map((name) => {
              const own = group.filter((i) => i.client?.name === name).sort((a, b) => a.period.localeCompare(b.period));
              return {
                name,
                dueOn: own[0].period,
                periods: own.map((i) => i.period),
                note: own.findLast((i) => i.evidence)?.evidence?.summary ?? null,
              };
            })
          : [],
        sop: null,
        trusted: false,
        priority: "normal",
        since: oldest,
        prioritySetBy: "default",
        priorityReason: "",
        priorityMoved: null,
        detail: `${first.duty.what}\n\nEvidence: ${first.duty.evidence}\n\n${[...clients].join(", ")}`,
        agent: null,
      });
    }
    // What the playbook still has coming this month (monthly and weekly duties).
    for (let key = addDays(today, 1); key <= monthEnd; key = addDays(key, 1)) {
      for (const duty of dutiesDueOn(firmInstant(key, 12), PLAYBOOK)) {
        if (duty.cadence === "daily") continue;
        const id = `duty-${encodeId(`${brand.slug}|${duty.id}|${key}`)}`;
        rows.push({
          id,
          source: "duty",
          title: duty.title,
          who: duty.scope === "client" ? "All clients" : brand.name,
          owner: dutyOwner(duty),
          ownerDetail: duty.owner,
          dueOn: key,
          state: "scheduled",
          href: page(id),
          sourceHref: "/operations",
          kind: `duty:${duty.id}`,
          pane: duty.scope === "client" ? "clients" : "other",
          // Same clients buildBoard will expect it of when the day comes.
          clients:
            duty.scope === "client"
              ? boardClients.filter((c) => c.stage === "active" && c.startsOn <= key).map((c) => ({ name: c.name, dueOn: key }))
              : [],
          sop: null,
          trusted: false,
          priority: "normal",
          since: key,
          prioritySetBy: "default",
          priorityReason: "",
          priorityMoved: null,
          detail: `${duty.what}\n\nEvidence: ${duty.evidence}`,
          agent: null,
        });
      }
    }
  }
  return rows;
}

async function offerRows(brandIds: string[], today: string, monthEnd: string) {
  const rows = await prisma.quote.findMany({
    where: {
      brandId: { in: brandIds },
      status: { notIn: CLOSED_OFFER },
      expiresAt: { gte: firmInstant(today, 0), lte: firmInstant(addDays(monthEnd, 1), 0) },
      OR: [{ engagement: null }, { engagement: { isTestProposal: false } }],
    },
    select: { id: true, status: true, expiresAt: true, client: { select: { name: true, company: true } } },
  });
  const items: RunItem[] = [];
  const marks: DayMark[] = [];
  for (const q of rows) {
    const dueOn = firmDateKey(q.expiresAt as Date);
    const who = q.client.company ?? q.client.name;
    marks.push({ date: dueOn, label: `${who} offer expires` });
    items.push({
      id: `offer-${q.id}`,
      source: "offer",
      title: "Offer expires: follow up before it lapses",
      who,
      owner: "you",
      ownerDetail: "Tom",
      dueOn,
      state: dueState(dueOn, today),
      href: `/run-sheet/offer-${q.id}`,
      sourceHref: `/offers/${q.id}`,
      kind: "offer:expiry",
      pane: null,
      clients: [],
      sop: null,
      trusted: false,
      priority: "normal",
      since: dueOn,
      prioritySetBy: "default",
      priorityReason: "",
      priorityMoved: null,
      detail: `Offer status: ${q.status}. Expires ${dueOn}.`,
      agent: null,
    });
  }
  return { items, marks };
}

async function invoiceRows(brandIds: string[], today: string, monthEnd: string): Promise<RunItem[]> {
  const rows = await prisma.customerArSnapshot.findMany({
    where: { brandId: { in: brandIds }, openBalance: { gt: 0 }, dueDate: { lte: new Date(`${monthEnd}T23:59:59Z`) } },
    select: { id: true, customerName: true, qboDocNumber: true, invoiceRef: true, dueDate: true, openBalance: true },
    take: 200,
  });
  return rows.map((r) => {
    const dueOn = (r.dueDate as Date).toISOString().slice(0, 10);
    const amount = Number(r.openBalance).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const ref = r.qboDocNumber ?? r.invoiceRef;
    return {
      id: `inv-${r.id}`,
      source: "invoice",
      title: `Unpaid invoice${ref ? ` ${ref}` : ""} · ${amount}`,
      who: r.customerName,
      owner: "auto",
      ownerDetail: "Agent, Tom approves any message",
      dueOn,
      state: dueState(dueOn, today),
      href: `/run-sheet/inv-${r.id}`,
      sourceHref: null,
      kind: "invoice:unpaid",
      pane: "clients",
      clients: [],
      sop: null,
      trusted: false,
      priority: "normal",
      since: dueOn,
      prioritySetBy: "default",
      priorityReason: "",
      priorityMoved: null,
      detail: `Open balance ${amount}, due ${dueOn}. Mirrored from QuickBooks.`,
      agent: null,
    } satisfies RunItem;
  });
}

async function isuzuRows(brandIds: string[], actorUserId: string, now: Date, today: string): Promise<RunItem[]> {
  const rows: RunItem[] = [];
  for (const brandId of brandIds) {
    const context = createBrandDataContext({ brandId, actorUserId });
    // Read only: the Isuzu tab seeds its own rows; the Run Sheet never writes them.
    const vehicle = await withBrandDataTransaction(context, (tx) =>
      tx.vehicle.findUnique({
        where: { brandId_key: { brandId, key: ISUZU_KEY } },
        select: {
          name: true,
          mileage: true,
          items: {
            orderBy: { position: "asc" },
            select: {
              kind: true,
              slug: true,
              title: true,
              status: true,
              summary: true,
              intervalMonths: true,
              intervalMiles: true,
              lastDoneAt: true,
              lastDoneMiles: true,
              createdAt: true,
            },
          },
        },
      }),
    );
    if (!vehicle) continue;
    for (const item of vehicle.items) {
      const due = item.kind === "maintenance" ? vehicleDue(item, vehicle.mileage, now) : null;
      if (!onRunSheet(item, due)) continue;
      // Maintenance due by miles has no date: it is due now.
      const dueOn = due ? (due.date ? firmDateKey(due.date) : today) : null;
      const id = `isuzu-${item.kind}-${item.slug}`;
      rows.push({
        id,
        source: "isuzu",
        title: runSheetTitle(item),
        who: vehicle.name,
        owner: "you",
        ownerDetail: "Tom",
        dueOn,
        state: item.status === "Waiting" ? "waiting" : due?.state === "overdue" ? "overdue" : dueState(dueOn, today),
        href: `/run-sheet/${id}`,
        sourceHref: `/isuzu/${KIND_PATH[item.kind as VehicleKind]}/${item.slug}`,
        kind: `isuzu:${item.kind}-${item.slug}`,
        pane: "other",
        clients: [],
        sop: null,
        trusted: false,
        priority: "normal",
        since: dueOn ?? firmDateKey(item.createdAt),
        prioritySetBy: "default",
        priorityReason: "",
        priorityMoved: null,
        detail: item.summary || null,
        agent: null,
      });
    }
  }
  return rows;
}

function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
