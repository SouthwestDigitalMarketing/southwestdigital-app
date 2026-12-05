"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ACTIVITY_KINDS, ADMISSIONS, ADMISSION_LABEL, CATEGORIES, CATEGORY_LABEL, CHANNELS, FOLLOW_UP_LIMIT, FORMATS, FORMAT_LABEL, FUNNEL,
  NEXT_STEP, OPEN_STATUSES, REGION_ORDER, funnelStep, type Region,
  INTENTS, INTENT_LABEL, PRESENTATION_STATUSES, PRESENTATION_STATUS_LABEL, RECORDING, RECORDING_LABEL, REGIONS, REGION_LABEL,
  STATUSES, STATUS_LABEL, TOPICS, TOPIC_LABEL, type Status,
} from "@/lib/speaking/fields";
import type { ImportReport, OrganizerResult } from "@/lib/speaking/store";
import {
  importCsvAction, logActivityAction, quickLogAction, saveDraftAction, saveOpportunityAction, savePresentationAction, saveSettingsAction, setDraftStatusAction, setTalkLeadAction,
} from "./actions";
import { button, card, primary, quoDialLink } from "./format";
import { FunnelStages } from "@/components/FunnelStages";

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
  talking: "bg-violet-50 text-violet-800",
  booked: "bg-emerald-50 text-emerald-800",
  done: "bg-emerald-600 text-white",
  declined: "bg-slate-200 text-slate-500",
};

/** The funnel step: "2 · Waiting on reply". */
export function StatusPill({ status }: { status: Status }) {
  const step = funnelStep(status);
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{step ? `${step} · ` : ""}{STATUS_LABEL[status]}</span>;
}

export type ListRow = {
  id: string; organization: string; category: string; city: string | null; status: Status; priority: number;
  nextFollowUp: string | null; nextAction: string | null; eventDate: string | null; contactName: string | null; leads: number;
  region: string | null;
};

/**
 * Opportunities as the dashboard's funnel card (Tom, 2026-12-03: "repurpose what we already
 * built"): the same step list, thermometers and tap-to-open, one row per group linking to its
 * page. Inside a step, groups are in call order: nearest first, best fit, oldest due.
 */
export function OpportunityFunnel({ rows, today }: { rows: ListRow[]; today: string }) {
  const order = (a: ListRow, b: ListRow) => (REGION_ORDER[a.region as Region] ?? 6) - (REGION_ORDER[b.region as Region] ?? 6)
    || a.priority - b.priority || (a.nextFollowUp ?? "9").localeCompare(b.nextFollowUp ?? "9") || a.organization.localeCompare(b.organization);
  const steps: Status[] = [...FUNNEL, "declined"];
  const stages = steps.map((status) => {
    const items = rows.filter((row) => row.status === status).sort(order);
    const dueNow = OPEN_STATUSES.includes(status) ? items.filter((row) => row.nextFollowUp && row.nextFollowUp <= today).length : 0;
    return {
      id: status,
      number: funnelStep(status) ?? 0,
      name: status === "declined" ? STATUS_LABEL.declined : NEXT_STEP[status],
      countLabel: `${STATUS_LABEL[status]} · ${items.length} group${items.length === 1 ? "" : "s"}`,
      right: dueNow ? <span className="text-red-700">{dueNow} due</span> : undefined,
      // No dates on the rows (Tom, 2026-12-03: they took the room the names need).
      items: items.map((row) => ({
        id: row.id,
        name: row.organization,
        sub: [row.city, row.nextAction].filter(Boolean).join(" · ") || null,
        href: `/speaking/opportunities/${row.id}`,
      })),
    };
  });
  const firstWithItems = stages.find((stage) => stage.items.length)?.id ?? null;
  return (
    <section className={`${card} mt-4`}>
      <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Speaking funnel · {rows.length} group{rows.length === 1 ? "" : "s"}</p>
      <FunnelStages stages={stages} emptyText="No groups on this step." initialOpenId={firstWithItems} />
    </section>
  );
}

const ORGANIZER_LABEL: Record<OrganizerResult, string> = {
  matched: "Matches a Contact",
  created: "New Contact",
  ambiguous: "Pick by hand",
  none: "No organizer yet",
  kept: "Already linked",
};

/**
 * Import Donna's CSV in two steps: a preview that saves nothing, then "Save" on the same
 * file. The preview runs the real import and rolls it back, so the counts are exact.
 */
export function ImportCsv() {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<ImportReport | null>(null);
  const [saved, setSaved] = useState<ImportReport | null>(null);
  const [problems, setProblems] = useState<Array<{ line: number; organization: string; error: string }>>([]);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Import CSV</button>;
  const shown = saved ?? preview;
  return (
    <div className={`${card} mt-3 w-full`}>
      <h2 className="text-lg font-semibold">Import Donna&apos;s CSV</h2>
      <p className="mt-1 text-sm text-slate-600">First you see what it would do; nothing is saved until you press Save. Organizers go into Contacts with the Speaking tag. A Contact already there only gets empty fields filled.</p>
      <input className="mt-3 block w-full text-sm" type="file" accept=".csv,text/csv" disabled={pending} onChange={async (event) => {
        const chosen = event.target.files?.[0];
        if (!chosen) return;
        const text = await chosen.text();
        setFile({ name: chosen.name, text });
        setSaved(null);
        run(() => importCsvAction(text, true), (result) => { setPreview(result.report ?? null); setProblems(result.problems ?? []); });
      }} />
      {pending ? <p className="mt-2 text-sm text-slate-500">Checking…</p> : null}
      {shown ? <div className="mt-3" role="status">
        <p className="font-semibold">{saved ? "Saved" : "Preview, nothing saved yet"}: {shown.created} new, {shown.updated} updated, {problems.length} skipped.</p>
        <p className="text-sm text-slate-600">Contacts: {shown.contacts.created} new, {shown.contacts.matched} matched, {shown.contacts.kept} already linked, {shown.contacts.ambiguous} to pick by hand, {shown.contacts.none} with no organizer yet.</p>
        <ul className="mt-2 max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
          {shown.rows.map((row) => <li key={`${row.line}-${row.organization}`} className="py-2">
            <span className="font-medium">{row.organization}</span> <span className="text-slate-500">({row.action === "add" ? "new" : "update"})</span>
            <span className="block text-slate-600">{ORGANIZER_LABEL[row.organizer.result]}{row.organizer.name ? `: ${row.organizer.name}` : ""}{row.organizer.note ? ` · ${row.organizer.note}` : ""}</span>
            {row.introducedBy ? <span className="block text-slate-600">Introduced by {row.introducedBy}</span> : null}
            {row.problem ? <span className="block text-amber-800">{row.problem}</span> : null}
          </li>)}
        </ul>
      </div> : null}
      {problems.length ? <ul className="mt-2 list-disc pl-5 text-sm text-red-800">{problems.map((problem) => <li key={problem.line}>Line {problem.line} {problem.organization}: {problem.error}</li>)}</ul> : null}
      <ErrorLine error={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        {preview && file && !saved ? <button className={primary} disabled={pending} onClick={() => run(() => importCsvAction(file.text, false), (result) => setSaved(result.report ?? null))}>Save {preview.created + preview.updated} from {file.name}</button> : null}
        <button className={button} onClick={() => { setOpen(false); setPreview(null); setSaved(null); setFile(null); }}>Close</button>
      </div>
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
  { key: "nextEventAt", label: "Their next event (Central)", type: "datetime" },
  { key: "applicationDeadline", label: "Speaker application deadline", type: "date" },
  { key: "applicationUrl", label: "Speaker application link", type: "url" },
  { key: "costNotes", label: "Costs (registration, travel)" },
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

export type ContactChoice = { id: string; name: string; company: string | null };

/** Add or edit one opportunity. */
export function OpportunityForm({ id, initial, contacts, onDone }: { id: string | null; initial: Editable; contacts: ContactChoice[]; onDone?: () => void }) {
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
      <label className={label}>Area
        <select className={input} name="region" defaultValue={initial.region ?? ""}><option value="">Not set</option>{REGIONS.map((value) => <option key={value} value={value}>{REGION_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Attend or pitch
        <select className={input} name="intent" defaultValue={initial.intent ?? ""}><option value="">Not set</option>{INTENTS.map((value) => <option key={value} value={value}>{INTENT_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Best talk
        <select className={input} name="topic" defaultValue={initial.topic ?? ""}><option value="">Not set</option>{TOPICS.map((value) => <option key={value} value={value}>{TOPIC_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Audience fit (5 = best)
        <select className={input} name="audienceFit" defaultValue={initial.audienceFit ?? ""}><option value="">Not set</option>{["5", "4", "3", "2", "1"].map((value) => <option key={value} value={value}>{value}</option>)}</select>
      </label>
      <label className={label}>Speaker admission
        <select className={input} name="speakerAdmission" defaultValue={initial.speakerAdmission ?? ""}><option value="">Not set</option>{ADMISSIONS.map((value) => <option key={value} value={value}>{ADMISSION_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Recording (ask first)
        <select className={input} name="recording" defaultValue={initial.recording ?? ""}><option value="">Not set</option>{RECORDING.map((value) => <option key={value} value={value}>{RECORDING_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Introduced by
        <select className={input} name="introducedBy" defaultValue={initial.introducedById ?? ""}><option value="">Nobody</option>{contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}{contact.company ? ` · ${contact.company}` : ""}</option>)}</select>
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

export function NewOpportunity({ contacts }: { contacts: ContactChoice[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={primary} onClick={() => setOpen(true)}>Add opportunity</button>;
  return <div className={`${card} mt-3 w-full`}><h2 className="mb-3 text-lg font-semibold">New opportunity</h2><p className="mb-3 text-sm text-slate-600">The organizer is matched in Contacts, or added with the Speaking tag when there is a name, email or phone.</p><OpportunityForm id={null} initial={{}} contacts={contacts} onDone={() => setOpen(false)} /></div>;
}

export function EditOpportunity({ id, initial, contacts }: { id: string; initial: Editable; contacts: ContactChoice[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Edit details</button>;
  return <div className={`${card} mt-3`}><OpportunityForm id={id} initial={initial} contacts={contacts} onDone={() => setOpen(false)} /></div>;
}

/**
 * Top of the opportunity page: Call opens Quo on the Real Estate Bookkeeper line, never the
 * phone's own dialer; Copy number is the fallback. The log buttons record what Tom did,
 * move the funnel step and set the next follow-up.
 */
export function ReachOut({ id, phone, email, site, contacted }: { id: string; phone: string | null; email: string | null; site: string | null; contacted: boolean }) {
  const { pending, error, run } = useAction();
  const [copied, setCopied] = useState(false);
  const quo = phone ? quoDialLink(phone) : null;
  return (
    <div className="grid gap-2">
      {quo ? <a className={`${primary} w-full text-center`} href={quo}>Call {phone} in Quo</a> : null}
      {phone ? <button type="button" className={`${button} w-full`} onClick={async () => {
        try { await navigator.clipboard.writeText(phone); setCopied(true); setTimeout(() => setCopied(false), 2_000); } catch { setCopied(false); }
      }}>{copied ? "Copied" : "Copy number"}</button> : null}
      {email ? <a className={`${button} w-full text-center`} href={`mailto:${email}`}>Email</a> : null}
      {site ? <a className={`${button} w-full text-center`} href={site} target="_blank" rel="noopener noreferrer">Website</a> : null}
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Log what happened</p>
      <button className={`${button} w-full`} disabled={pending} onClick={() => run(() => quickLogAction(id, "left_message", contacted))}>Left a message</button>
      <button className={`${button} w-full`} disabled={pending} onClick={() => run(() => quickLogAction(id, "emailed", contacted))}>Emailed</button>
      <button className={`${button} w-full`} disabled={pending} onClick={() => run(() => quickLogAction(id, "talked", contacted))}>Talked to them</button>
      <ErrorLine error={error} />
    </div>
  );
}

const KIND_LABEL: Record<(typeof ACTIVITY_KINDS)[number], string> = {
  contacted: "We reached out",
  followed_up: "We followed up",
  replied: "They replied / we talked",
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

/** Goals (Tom: 2 talks a week; 5 calls a day and 25 organizers a month are benchmarks). */
export function GoalTargets({ weekly, daily, monthly }: { weekly: number; daily: number; monthly: number }) {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="text-sm text-slate-600 underline underline-offset-2" onClick={() => setOpen(true)}>Change goals</button>;
  return (
    <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      run(() => saveSettingsAction({ weeklyTarget: Number(data.get("weeklyTarget")), dailyCallTarget: Number(data.get("dailyCallTarget")), monthlyContactTarget: Number(data.get("monthlyContactTarget")) }), () => setOpen(false));
    }}>
      <label className={label}>Talks a week<input className={`${input} w-24`} name="weeklyTarget" type="number" min={0} max={50} defaultValue={weekly} /></label>
      <label className={label}>Calls a day<input className={`${input} w-24`} name="dailyCallTarget" type="number" min={0} max={100} defaultValue={daily} /></label>
      <label className={label}>Organizers a month<input className={`${input} w-24`} name="monthlyContactTarget" type="number" min={0} max={1000} defaultValue={monthly} /></label>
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

export type PresentationFields = {
  title: string; topic: string | null; audience: string | null; summary: string | null; lengths: string | null;
  status: string; slidesUrl: string | null; notes: string | null; sortOrder: number;
};

/** Add or edit one talk on the Presentations tab. */
export function PresentationForm({ id, initial, onDone }: { id: string | null; initial?: PresentationFields; onDone: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <form className="grid grid-cols-1 gap-3" onSubmit={(event) => {
      event.preventDefault();
      const fields = Object.fromEntries([...new FormData(event.currentTarget).entries()].map(([key, value]) => [key, String(value)]));
      run(() => savePresentationAction(id, fields), onDone);
    }}>
      <label className={label}>Title<input className={input} name="title" required maxLength={200} defaultValue={initial?.title ?? ""} /></label>
      <label className={label}>Status
        <select className={input} name="status" defaultValue={initial?.status ?? "draft"}>{PRESENTATION_STATUSES.map((value) => <option key={value} value={value}>{PRESENTATION_STATUS_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Topic (links it to groups that chose this talk)
        <select className={input} name="topic" defaultValue={initial?.topic ?? ""}><option value="">Other</option>{TOPICS.map((value) => <option key={value} value={value}>{TOPIC_LABEL[value]}</option>)}</select>
      </label>
      <label className={label}>Who it is for<textarea className={`${input} min-h-20`} name="audience" defaultValue={initial?.audience ?? ""} /></label>
      <label className={label}>What it covers<textarea className={`${input} min-h-36`} name="summary" defaultValue={initial?.summary ?? ""} /></label>
      <label className={label}>Lengths<input className={input} name="lengths" maxLength={200} placeholder="10, 20-30, 45-60 min" defaultValue={initial?.lengths ?? ""} /></label>
      <label className={label}>Slides link<input className={input} name="slidesUrl" type="url" placeholder="https://…" defaultValue={initial?.slidesUrl ?? ""} /></label>
      <label className={label}>Notes<textarea className={`${input} min-h-20`} name="notes" defaultValue={initial?.notes ?? ""} /></label>
      <input type="hidden" name="sortOrder" value={String(initial?.sortOrder ?? 100)} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button className={primary} type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <button className={button} type="button" onClick={onDone}>Cancel</button>
      </div>
      <ErrorLine error={error} />
    </form>
  );
}

export function EditPresentation({ id, initial }: { id: string; initial: PresentationFields }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={button} onClick={() => setOpen(true)}>Edit</button>;
  return <div className="mt-3 w-full"><PresentationForm id={id} initial={initial} onDone={() => setOpen(false)} /></div>;
}

export function NewPresentation() {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={primary} onClick={() => setOpen(true)}>Add presentation</button>;
  return <div className={`${card} mt-3 w-full`}><h2 className="mb-3 text-lg font-semibold">New presentation</h2><PresentationForm id={null} onDone={() => setOpen(false)} /></div>;
}

