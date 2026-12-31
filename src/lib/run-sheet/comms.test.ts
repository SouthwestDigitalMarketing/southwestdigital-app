import { describe, expect, it } from "vitest";
import { commsRows, isAcknowledgment, isReply, needsReply, normalizeParty, openThread, type ClientParties, type CommEvent } from "./comms";

const PHONE = "+19365201001";
const EMAIL = "discountmaidservice@outlook.com";
const ev = (channel: string, direction: string, at: string, over: Partial<CommEvent> = {}): CommEvent => ({
  channel, direction, status: "", party: channel === "email" || channel === "draft" ? EMAIL : PHONE, at: new Date(at), preview: "", ref: "", ...over,
});
const aaa: ClientParties = { client: "AAA DISCOUNT MAID SERVICE", key: "aaa-discount-maid-service", parties: new Map([[PHONE, "Racquel Hursh"], [EMAIL, "Racquel Hursh"]]) };

// Racquel's December, as it happened (UTC).
const racquel = [
  ev("sms", "out", "2026-12-20T21:52:44Z", { ref: "SMS #675" }),
  ev("sms", "in", "2026-12-21T16:56:00Z", { ref: "SMS #676" }),
  ev("sms", "out", "2026-12-21T16:57:00Z", { ref: "SMS #677" }),
  ev("sms", "in", "2026-12-21T16:58:00Z", { ref: "SMS #678", preview: "Ok, thank you" }),
  ev("sms", "in", "2026-12-22T03:58:00Z", { ref: "SMS #679", preview: "Could you please check" }),
  ev("sms", "in", "2026-12-22T04:11:00Z", { ref: "SMS #680", preview: "Sorry to bother you Thomas" }),
  ev("email", "in", "2026-12-27T20:33:00Z", { ref: "Zoho Inbox UID 1399", preview: "Aaa discount maid service/quick books" }),
  ev("call", "in", "2026-12-30T17:59:44Z", { status: "no-answer", ref: "Quo call #709" }),
  ev("sms", "in", "2026-12-30T18:25:21Z", { ref: "SMS #686", preview: "Please call me when you get a chance" }),
  ev("draft", "out", "2026-12-30T23:44:46Z", { ref: "Zoho Drafts UID 677", preview: "How to send your bank statements (3 easy steps)" }),
];

describe("normalizeParty", () => {
  it("phones to E.164, emails lowercased, junk to null", () => {
    expect(normalizeParty("(936) 520-1001")).toBe(PHONE);
    expect(normalizeParty("1-936-520-1001")).toBe(PHONE);
    expect(normalizeParty(" DiscountMaidService@Outlook.com ")).toBe(EMAIL);
    expect(normalizeParty("520-1001")).toBeNull();
    expect(normalizeParty("")).toBeNull();
  });
});

describe("what counts as a reply, and what is owed one", () => {
  it("a connected call either way is a reply; a missed call is owed one; our unanswered call is neither", () => {
    expect(isReply({ channel: "call", direction: "in", status: "completed" })).toBe(true);
    expect(isReply({ channel: "call", direction: "out", status: "completed" })).toBe(true);
    expect(needsReply({ channel: "call", direction: "in", status: "no-answer", preview: "" })).toBe(true);
    expect(isReply({ channel: "call", direction: "out", status: "no-answer" })).toBe(false);
    expect(needsReply({ channel: "call", direction: "out", status: "no-answer", preview: "" })).toBe(false);
  });

  it("a text that only says thanks or OK is not owed an answer; a question is", () => {
    for (const t of ["Ok, thank you", "Will do and thank you", "Thanks!", "👍", "Got it, thanks so much"]) expect(isAcknowledgment(t)).toBe(true);
    for (const t of ["Ok?", "Thank you, can you call me", "Did you get my statements", ""]) expect(isAcknowledgment(t)).toBe(false);
  });

  it("a draft is not a reply; a handled mark is", () => {
    expect(isReply({ channel: "draft", direction: "out", status: "" })).toBe(false);
    expect(isReply({ channel: "handled", direction: "out", status: "" })).toBe(true);
  });
});

describe("openThread: Racquel, 12/31", () => {
  it("everything since our 12/21 10:57 AM text is waiting, with the unsent draft", () => {
    const thread = openThread(racquel)!;
    expect(thread.lastReply?.ref).toBe("SMS #677");
    expect(thread.waiting.map((e) => e.ref)).toEqual(["SMS #679", "SMS #680", "Zoho Inbox UID 1399", "Quo call #709", "SMS #686"]);
    expect(thread.drafts.map((e) => e.ref)).toEqual(["Zoho Drafts UID 677"]);
  });

  it("clears once Tom calls her back and they talk", () => {
    expect(openThread([...racquel, ev("call", "out", "2026-12-31T15:00:00Z", { status: "completed" })])).toBeNull();
  });

  it("a callback that rings out keeps the row, noted as a try", () => {
    const thread = openThread([...racquel, ev("call", "out", "2026-12-31T15:00:00Z", { status: "no-answer", ref: "Quo call #710" })])!;
    expect(thread.waiting).toHaveLength(5);
    expect(thread.tries.map((e) => e.ref)).toEqual(["Quo call #710"]);
  });

  it("sending the email clears it; a new text after that opens it again", () => {
    const sent = [...racquel, ev("email", "out", "2026-12-31T15:00:00Z")];
    expect(openThread(sent)).toBeNull();
    expect(openThread([...sent, ev("sms", "in", "2026-12-31T16:00:00Z")])!.waiting).toHaveLength(1);
  });

  it("a handled mark clears it", () => {
    expect(openThread([...racquel, ev("handled", "out", "2026-12-31T15:00:00Z", { party: "client:aaa-discount-maid-service" })])).toBeNull();
  });
});

describe("commsRows", () => {
  it("one Urgent row on the client's own sheet, newest first in the title, every item in the details", () => {
    const [row] = commsRows([aaa], racquel, "2026-12-31");
    expect(row).toMatchObject({
      source: "comms", priority: "urgent", prioritySetBy: "rules", owner: "you", pane: "clients",
      clients: [{ name: "AAA DISCOUNT MAID SERVICE", dueOn: "2026-12-21" }], dueOn: "2026-12-21", state: "overdue",
      ownerDetail: "Draft ready: needs your yes", kind: "client-comms",
    });
    expect(row.title).toBe("Reply to Racquel Hursh (AAA DISCOUNT MAID SERVICE): text 12/30 12:25 PM, missed call 12/30 11:59 AM, 3 more since 12/21 · reply drafted, not sent");
    expect(row.detail).toContain('- text 12/30 12:25 PM from Racquel Hursh: "Please call me when you get a chance" (SMS #686)');
    expect(row.detail).toContain("Reply drafted, not sent: \"How to send your bank statements (3 easy steps)\" (Zoho Drafts UID 677, 12/30 5:44 PM). Needs your yes.");
  });

  it("no row for a client who is answered, and other clients' messages never land on this one", () => {
    const other = ev("sms", "in", "2026-12-30T12:00:00Z", { party: "+12815550100" });
    expect(commsRows([aaa], [...racquel.slice(0, 3), other], "2026-12-31")).toEqual([]);
  });
});
