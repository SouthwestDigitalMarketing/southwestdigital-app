import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { COMM_CHANNELS, normalizeParty } from "./comms";
import { matchClient } from "./clientList";
import { loadClientParties } from "./commsStore";

/** One event as tools/comms-watch sends it. */
export const commEventSchema = z.object({
  externalId: z.string().trim().min(1).max(300),
  channel: z.enum(COMM_CHANNELS as [string, ...string[]]),
  direction: z.enum(["in", "out"]),
  status: z.string().trim().max(40).default(""),
  party: z.string().transform((v, ctx) => normalizeParty(v) ?? (ctx.addIssue({ code: "custom", message: `Not a phone or email: ${v}` }), z.NEVER)),
  at: z.coerce.date(),
  preview: z.string().trim().max(200).default(""),
  ref: z.string().trim().max(120).default(""),
});
export type CommEventInput = z.infer<typeof commEventSchema>;

type Context = { brandId: string; actorUserId: string };

/** Every active client's phones and emails, flat, for the watcher to know whose messages to send. */
export async function listParties({ brandId, actorUserId }: Context) {
  const clients = await withBrandDataTransaction(createBrandDataContext({ brandId, actorUserId }), (tx) => loadClientParties(tx, brandId));
  return clients.flatMap((c) => [...c.parties].map(([party, name]) => ({ client: c.client, key: c.key, party, name })));
}

/**
 * Saves events by their provider id (a repeat updates status and preview). With `drafts`, the list is
 * the whole of Drafts now: draft rows not in it were sent or deleted and are removed.
 */
export async function saveEvents({ brandId, actorUserId }: Context, events: CommEventInput[], drafts?: CommEventInput[]) {
  return withBrandDataTransaction(createBrandDataContext({ brandId, actorUserId }), async (tx) => {
    let saved = 0;
    for (const e of [...events, ...(drafts ?? [])]) {
      const data = { channel: e.channel, direction: e.direction, status: e.status, party: e.party, at: e.at, preview: e.preview, ref: e.ref };
      await tx.clientComm.upsert({
        where: { brandId_externalId: { brandId, externalId: e.externalId } },
        create: { brandId, externalId: e.externalId, ...data },
        update: data,
      });
      saved += 1;
    }
    let removed = 0;
    if (drafts) {
      const keep = drafts.map((d) => d.externalId);
      ({ count: removed } = await tx.clientComm.deleteMany({ where: { brandId, channel: "draft", externalId: { notIn: keep } } }));
    }
    return { saved, removed };
  });
}

/** "Handled": we answered the client some way SWapp cannot see. Clears the client's row until they write again. */
export async function markHandled({ brandId, actorUserId }: Context, asked: string, summary: string, by: string) {
  return withBrandDataTransaction(createBrandDataContext({ brandId, actorUserId }), async (tx) => {
    const clients = await loadClientParties(tx, brandId);
    const match = matchClient(asked, clients.map((c) => c.client));
    if (!("name" in match)) return { error: match.matches.length ? `Could be: ${match.matches.join(", ")}.` : `No client matches "${asked}".` };
    const client = clients.find((c) => c.client === match.name)!;
    await tx.clientComm.create({
      data: {
        brandId, externalId: `handled:${randomUUID()}`, channel: "handled", direction: "out",
        party: `client:${client.key}`, at: new Date(), preview: summary.slice(0, 200), ref: `marked by ${by}`.slice(0, 120),
      },
    });
    return { client: client.client };
  });
}
