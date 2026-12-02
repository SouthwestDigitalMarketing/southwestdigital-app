"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  ACTIVITY_KINDS, CATEGORIES, CATEGORY_LABEL, CHANNELS, FOLLOW_UP_LIMIT, FORMATS, FORMAT_LABEL, STATUSES, STATUS_LABEL,
  type Status,
} from "@/lib/speaking/fields";
import {
  importCsvAction, logActivityAction, saveDraftAction, saveOpportunityAction, saveSettingsAction, setDraftStatusAction, setTalkLeadAction,
} from "./actions";
import { button, card, dayLabel, primary, talkTime } from "./format";

const input = "ui-focus-ring min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900";
const label = "flex min-w-0 flex-col gap-1 text-sm font-medium text-slate-700";

/** Run a server action, show "Saving…", surface the error, refresh on success. */
function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run<T extends { error?: string }>(action: () => Promise<T>, after?: (result: T) => void) {
    setError(null);
    start(async () => {
      try {
        const result = await action();
        if (result.error) setError(result.error);
        else { after?.(result); router.refresh(); }
      } catch { setError("That did not save. Check your connection and try again."); }
    });
  }
  return { pending, error, setError, run };
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null;
}

const STATUS_STYLE: Record<Status, string> = {
  researching: "bg-slate-100 text-slate-700",
  contacted: "bg-blue-50 text-blue-800",
  follow_up: "bg-amber-50 text-amber-800",
  booked: "bg-emerald-50 text-emerald-800",
  done: "bg-emerald-600 text-white",
  declined: "bg-slate-200 text-slate-500",
};

export function StatusPill({ status }: { status: Status }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export type ListRow = {
  id: string; organization: string; category: string; city: string | null; status: Status; priority: number;
  nextFollowUp: string | null; nextAction: string | null; eventDate: string | null; contactName: string | null; leads: number;
};

/** Opportunities: one table, filter by status, search by name or city. */
export function OpportunityTable({ rows }: { rows: ListRow[] }) {
  const [status, setStatus] = useState<Status | "all" | "open">("open");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => status === "all" || (status === "open" ? ["researching", "contacted", "follow_up"].includes(row.status) : row.status === status))
      .filter((row) => words.every((word) => `${row.organization} ${row.city ?? ""} ${row.contactName ?? ""}`.toLowerCase().includes(word)));
  }, [rows, status, query]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((value) => [value, rows.filter((row) => row.status === value).length])), [rows]);
  return (
    <section className="mt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className={`${label} sm:w-56`}>Show
          <select className={input} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="open">Still working ({counts.researching + counts.contacted + counts.follow_up})</option>
            <option value="all">All ({rows.length})</option>
            {STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]} ({counts[value]})</option>)}
          </select>
        </label>
        <label className={`${label} flex-1`}>Search
          <input className={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Organization, city or contact" />
        </label>
      </div>
      <div className={`${card} mt-3 overflow-x-auto p-0 sm:p-0`}>
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-3 py-2">Organization</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Next</th><th className="px-3 py-2 text-right">P</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((row) => <tr key={row.id} className="align-top">
              <td className="px-3 py-2"><Link className="font-medium text-slate-900 underline-offset-2 hover:underline" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link>{row.city ? <span className="block text-xs text-slate-500">{row.city}</span> : null}</td>
              <td className="px-3 py-2 text-slate-600">{CATEGORY_LABEL[row.category as keyof typeof CATEGORY_LABEL] ?? row.category}</td>
              <td className="px-3 py-2"><StatusPill status={row.status} /></td>
              <td className="px-3 py-2 text-slate-600">{row.eventDate ? talkTime(row.eventDate) : row.nextFollowUp ? `${dayLabel(row.nextFollowUp)}${row.nextAction ? ` · ${row.nextAction}` : ""}` : "—"}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.priority}</td>
            </tr>)}
            {!shown.length ? <tr><td colSpan={5} className="px-3 py-4 text-slate-500">Nothing matches.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Import Donna's CSV. Rows with problems are listed and skipped; the rest are saved. */
export function ImportCsv() {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [problems, setProblems] = useState<Array<{ line: number; organization: string; error: string }>>([]);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Import CSV</button>;
  return (
    <div className={`${card} mt-3 w-full`}>
      <h2 className="text-lg font-semibold">Import Donna&apos;s CSV</h2>
      <p className="mt-1 text-sm text-slate-600">Columns as in swapp-fields.md. A row already here (same id, or same organization and city) is updated; its status and follow-ups stay as they are in SWapp.</p>
      <input className="mt-3 block w-full text-sm" type="file" accept=".csv,text/csv" disabled={pending} onChange={async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        run(() => importCsvAction(text), (result) => {
          setReport(`${result.created ?? 0} added, ${result.updated ?? 0} updated, ${result.problems?.length ?? 0} skipped.`);
          setProblems(result.problems ?? []);
        });
      }} />
      {pending ? <p className="mt-2 text-sm text-slate-500">Importing…</p> : null}
      {report ? <p role="status" className="mt-2 text-sm font-medium">{report}</p> : null}
      {problems.length ? <ul className="mt-2 list-disc pl-5 text-sm text-red-800">{problems.map((problem) => <li key={problem.line}>Line {problem.line} {problem.organization}: {problem.error}</li>)}</ul> : null}
      <ErrorLine error={error} />
      <button className={`${button} mt-3`} onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}

export type Editable = Record<string, string>;

const FIELDS: Array<{ key: string; label: string; type?: "text" | "url" | "email" | "number" | "date" | "datetime" | "textarea"; wide?: boolean }> = [
  { key: "city", label: "City" },
  { key: "meetingCadence", label: "Meets (weekly, monthly…)" },
  { key: "meetingDayTime", label: "Meeting day and time" },
  { key: "venue", label: "Venue or platform" },
  { key: "virtualLink", label: "Video link", type: "url" },
  { key: "audience", label: "Audience", wide: true },
  { key: "audienceSize", label: "Audience size", type: "number" },
  { key: "howTheyBook", label: "How they book speakers" },
  { key: "contactName", label: "Contact name" },
  { key: "contactEmail", label: "Contact email", type: "email" },
  { key: "contactPhone", label: "Contact phone" },
  { key: "contactFormUrl", label: "Contact form", type: "url" },
  { key: "sourceUrl", label: "Where the contact came from", type: "url" },
  { key: "talkTitle", label: "Talk" },
  { key: "eventDate", label: "Talk date and time (Central)", type: "datetime" },
  { key: "eventMinutes", label: "Length (minutes)", type: "number" },
  { key: "lastContactAt", label: "Last contact", type: "date" },
  { key: "nextFollowUp", label: "Next follow-up", type: "date" },
  { key: "nextAction", label: "Next step" },
  { key: "followUpCount", label: "Follow-ups so far", type: "number" },
  { key: "leadSource", label: "How we found them" },
  { key: "leadsGenerated", label: "Leads from the talk", type: "number" },
  { key: "clientsWon", label: "Clients won", type: "number" },
  { key: "notes", label: "Notes", type: "textarea", wide: true },
];

/** Add or edit one opportunity. */
export function OpportunityForm({ id, initial, onDone }: { id: string | null; initial: Editable; onDone?: () => void }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  return (
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const fields = Object.fromEntries([...new FormData(event.currentTarget).entries()].map(([key, value]) => [key, String(value)]));
      run(() => saveOpportunityAction(id, fields), (result) => {
        onDone?.();
        if (!id && result.id) router.push(`/speaking/opportunities/${result.id}`);
      });
    }}>
      <label className={`${label} sm:col-span-2`}>Organization
        <input className={input} name="organization" required maxLength={200} defaultValue={initial.organization ?? ""} />
      </label>
      <label className={label}>Type
        <select className={input} name="category" defaultValue={initial.category || "other"}>{CATEGORIES.map((value) => <option key={value} value={value}>{CATEGORY_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Format
        <select className={input} name="format" defaultValue={initial.format ?? ""}><option value="">Not known</option>{FORMATS.map((value) => <option key={value} value={value}>{FORMAT_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Status
        <select className={input} name="status" defaultValue={initial.status || "researching"}>{STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Priority (1 = best fit)
        <select className={input} name="priority" defaultValue={initial.priority || "3"}>{["1", "2", "3"].map((value) => <option key={value} value={value}>{value}</option>)}</select>
      </label>
      <label className={label}>How we reach them
        <select className={input} name="channel" defaultValue={initial.channel ?? ""}><option value="">Not set</option>{CHANNELS.map((value) => <option key={value} value={value}>{value.replace("_", " ")}</option>)}</select>
      </label>
      {FIELDS.map((field) => <label key={field.key} className={`${label} ${field.wide ? "sm:col-span-2" : ""}`}>{field.label}
        {field.type === "textarea"
          ? <textarea className={`${input} min-h-28`} name={field.key} defaultValue={initial[field.key] ?? ""} />
          : <input className={input} name={field.key} defaultValue={initial[field.key] ?? ""}
              type={field.type === "datetime" ? "datetime-local" : field.type === "number" ? "number" : field.type ?? "text"}
              min={field.type === "number" ? 0 : undefined} inputMode={field.type === "number" ? "numeric" : undefined} />}
      </label>)}
      <div className="flex gap-2 sm:col-span-2">
        <button className={primary} type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        {onDone ? <button className={button} type="button" onClick={onDone}>Cancel</button> : null}
      </div>
      <div className="sm:col-span-2"><ErrorLine error={error} /></div>
    </form>
  );
}

export function NewOpportunity() {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={primary} onClick={() => setOpen(true)}>Add opportunity</button>;
  return <div className={`${card} mt-3 w-full`}><h2 className="mb-3 text-lg font-semibold">New opportunity</h2><OpportunityForm id={null} initial={{}} onDone={() => setOpen(false)} /></div>;
}

export function EditOpportunity({ id, initial }: { id: string; initial: Editable }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Edit details</button>;
  return <div className={`${card} mt-3`}><OpportunityForm id={id} initial={initial} onDone={() => setOpen(false)} /></div>;
}

const KIND_LABEL: Record<(typeof ACTIVITY_KINDS)[number], string> = {
  contacted: "We reached out",
  followed_up: "We followed up",
  replied: "They replied",
  booked: "Booked a date (Tom said yes)",
  spoke: "Tom gave the talk",
  declined: "Declined / gone cold",
  note: "Note",
};

/** Log what happened; the record moves along (status, follow-up count, next date). */
export function ActivityForm({ id, followUpCount }: { id: string; followUpCount: number }) {
  const { pending, error, run } = useAction();
  const [kind, setKind] = useState<(typeof ACTIVITY_KINDS)[number]>("contacted");
  const [formKey, setFormKey] = useState(0);
  return (
    <form key={formKey} className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      run(() => logActivityAction({
        id, kind, note: String(data.get("note") ?? ""), nextFollowUp: String(data.get("nextFollowUp") ?? ""),
        nextAction: String(data.get("nextAction") ?? ""), eventDate: String(data.get("eventDate") ?? ""),
      }), () => setFormKey((value) => value + 1));
    }}>
      <label className={label}>What happened
        <select className={input} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>{ACTIVITY_KINDS.map((value) => <option key={value} value={value}>{KIND_LABEL[value]}</option>)}</select>
      </label>
      {kind === "booked"
        ? <label className={label}>Talk date and time (Central)<input className={input} name="eventDate" type="datetime-local" required /></label>
        : <label className={label}>Next follow-up<input className={input} name="nextFollowUp" type="date" /></label>}
      <label className={label}>Next step<input className={input} name="nextAction" maxLength={300} placeholder="e.g. Call the program chair" /></label>
      <label className={label}>Note<input className={input} name="note" maxLength={2000} /></label>
      {kind === "followed_up" && followUpCount + 1 >= FOLLOW_UP_LIMIT ? <p className="text-sm text-amber-800 sm:col-span-2">This is follow-up {followUpCount + 1} of {FOLLOW_UP_LIMIT}. After that, mark it declined.</p> : null}
      <div className="sm:col-span-2"><button className={primary} type="submit" disabled={pending}>{pending ? "Saving…" : "Log it"}</button><ErrorLine error={error} /></div>
    </form>
  );
}

export function TalkLeads({ id, linked, choices }: { id: string; linked: Array<{ id: string; name: string; company: string | null }>; choices: Array<{ id: string; name: string; company: string | null }> }) {
  const { pending, error, run } = useAction();
  const [leadId, setLeadId] = useState("");
  const free = choices.filter((choice) => !linked.some((lead) => lead.id === choice.id));
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {linked.map((lead) => <li key={lead.id} className="flex items-center gap-2 py-2">
          <Link className="flex-1 font-medium underline-offset-2 hover:underline" href={`/leads/${lead.id}`}>{lead.name}{lead.company ? <span className="ml-2 text-sm font-normal text-slate-500">{lead.company}</span> : null}</Link>
          <button className={button} disabled={pending} onClick={() => run(() => setTalkLeadAction(id, lead.id, false))}>Remove</button>
        </li>)}
        {!linked.length ? <li className="py-2 text-slate-500">No CRM leads linked yet.</li> : null}
      </ul>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <select className={input} value={leadId} onChange={(event) => setLeadId(event.target.value)} aria-label="CRM lead">
          <option value="">Choose a CRM lead…</option>
          {free.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}{choice.company ? ` · ${choice.company}` : ""}</option>)}
        </select>
        <button className={button} disabled={pending || !leadId} onClick={() => run(() => setTalkLeadAction(id, leadId, true), () => setLeadId(""))}>Link lead</button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

export type DraftRow = { id: string; opportunityId: string; organization?: string; toEmail: string | null; subject: string; body: string; status: string };

/** Drafts are words only. Approve hands them to Donna; she still waits for Tom's "send". */
export function DraftCard({ draft, canApprove, showOrganization }: { draft: DraftRow; canApprove: boolean; showOrganization?: boolean }) {
  const { pending, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  if (editing) return <DraftEditor opportunityId={draft.opportunityId} draft={draft} onDone={() => setEditing(false)} />;
  return (
    <article className="rounded-xl border border-slate-200 p-3">
      {showOrganization && draft.organization ? <Link className="text-sm font-semibold underline-offset-2 hover:underline" href={`/speaking/opportunities/${draft.opportunityId}`}>{draft.organization}</Link> : null}
      <p className="text-sm text-slate-600">To: {draft.toEmail ?? "(no address yet)"}</p>
      <p className="mt-1 font-semibold">{draft.subject}</p>
      <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{draft.body}</p>
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{draft.status === "approved" ? "Approved · Donna will put it in Zoho drafts" : draft.status === "handed_off" ? "In Zoho drafts · waits for your “send”" : "Draft · not approved"}</p>
      {draft.status === "handed_off" ? null : <div className="mt-2 flex flex-wrap gap-2">
        {draft.status === "draft" && canApprove ? <button className={primary} disabled={pending} onClick={() => run(() => setDraftStatusAction(draft.id, "approved"))}>Approve words</button> : null}
        {draft.status === "approved" ? <button className={button} disabled={pending} onClick={() => run(() => setDraftStatusAction(draft.id, "draft"))}>Take back approval</button> : null}
        <button className={button} disabled={pending} onClick={() => setEditing(true)}>Edit</button>
        <button className={button} disabled={pending} onClick={() => run(() => setDraftStatusAction(draft.id, "discarded"))}>Discard</button>
      </div>}
      <ErrorLine error={error} />
    </article>
  );
}

export function DraftEditor({ opportunityId, draft, defaultTo, bookingUrl, onDone }: { opportunityId: string; draft?: DraftRow; defaultTo?: string | null; bookingUrl?: string | null; onDone: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <form className="grid gap-3 rounded-xl border border-slate-200 p-3" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      run(() => saveDraftAction({ opportunityId, draftId: draft?.id ?? "", toEmail: String(data.get("toEmail") ?? ""), subject: String(data.get("subject") ?? ""), body: String(data.get("body") ?? "") }), onDone);
    }}>
      <label className={label}>To<input className={input} name="toEmail" type="email" defaultValue={draft?.toEmail ?? defaultTo ?? ""} /></label>
      <label className={label}>Subject<input className={input} name="subject" required maxLength={300} defaultValue={draft?.subject ?? ""} /></label>
      <label className={label}>Email<textarea className={`${input} min-h-48`} name="body" required defaultValue={draft?.body ?? (bookingUrl ? `\n\nIf it is easier, pick a time for a quick call: ${bookingUrl}` : "")} /></label>
      <p className="text-sm text-slate-600">Saving does not send anything. {draft?.status === "approved" ? "Changing an approved draft takes the approval back." : ""}</p>
      <div className="flex gap-2"><button className={primary} type="submit" disabled={pending}>{pending ? "Saving…" : "Save draft"}</button><button className={button} type="button" onClick={onDone}>Cancel</button></div>
      <ErrorLine error={error} />
    </form>
  );
}

/** A new draft starts with the "Speaking inquiry" booking link when one is saved. */
export function NewDraft({ opportunityId, defaultTo, bookingUrl }: { opportunityId: string; defaultTo: string | null; bookingUrl: string | null }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Draft email</button>;
  return <DraftEditor opportunityId={opportunityId} defaultTo={defaultTo} bookingUrl={bookingUrl} onDone={() => setOpen(false)} />;
}

/** Weekly target (Tom, 2026-12-02: 2 a week). */
export function WeeklyTarget({ target }: { target: number }) {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="text-sm text-slate-600 underline underline-offset-2" onClick={() => setOpen(true)}>Change target</button>;
  return (
    <form className="mt-2 flex items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      run(() => saveSettingsAction({ weeklyTarget: Number(new FormData(event.currentTarget).get("weeklyTarget")) }), () => setOpen(false));
    }}>
      <label className={label}>Talks a week<input className={`${input} w-24`} name="weeklyTarget" type="number" min={0} max={50} defaultValue={target} /></label>
      <button className={primary} disabled={pending}>Save</button>
      <button className={button} type="button" onClick={() => setOpen(false)}>Cancel</button>
      <ErrorLine error={error} />
    </form>
  );
}

/** The Zoho subscription link and the Cal.com booking link. */
export function CalendarSettings({ feedUrl, bookingUrl }: { feedUrl: string | null; bookingUrl: string | null }) {
  const { pending, error, run } = useAction();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">On your Zoho calendar</h3>
        {feedUrl ? <>
          <p className="mt-1 text-sm text-slate-600">In Zoho Calendar: Settings → Calendars → Subscribe → By URL, and paste this link. Talks show as events; each morning gets one line like “Speaking: 3 follow-ups, 1 talk”. Keep the link private.</p>
          <input className={`${input} mt-2 font-mono text-xs`} readOnly value={feedUrl} onFocus={(event) => event.currentTarget.select()} aria-label="Calendar link" />
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={button} onClick={async () => { try { await navigator.clipboard.writeText(feedUrl); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy link"}</button>
            <button className={button} disabled={pending} onClick={() => run(() => saveSettingsAction({ newFeedLink: true }))}>Make a new link (old one stops)</button>
          </div>
        </> : <>
          <p className="mt-1 text-sm text-slate-600">Make a private link, then subscribe to it once in Zoho Calendar.</p>
          <button className={`${primary} mt-2`} disabled={pending} onClick={() => run(() => saveSettingsAction({ newFeedLink: true }))}>Make calendar link</button>
        </>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); run(() => saveSettingsAction({ bookingUrl: String(new FormData(event.currentTarget).get("bookingUrl") ?? "") })); }}>
        <h3 className="font-semibold">“Speaking inquiry” booking link (Cal.com)</h3>
        <p className="mt-1 text-sm text-slate-600">New drafts end with it, so planners can pick a time for a short call.</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input className={input} name="bookingUrl" type="url" placeholder="https://cal.com/…" defaultValue={bookingUrl ?? ""} aria-label="Booking link" />
          <button className={button} disabled={pending}>Save</button>
        </div>
      </form>
      <ErrorLine error={error} />
    </div>
  );
}

