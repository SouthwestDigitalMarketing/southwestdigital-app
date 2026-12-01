"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type KeyboardEvent } from "react";
import {
  AUTO_PHOTO_SECTIONS,
  DAY_TAB_KINDS,
  SECTIONS,
  TRIP_STATUSES,
  TRIP_STATUS_LABELS,
  budgetTotals,
  documentWarnings,
  documentsReady,
  formatMoney,
  itemsWithoutPhoto,
  itemsWithoutPin,
  mapPins,
  needsJapanSwitch,
  OPTION_SORTS,
  optionTotal,
  sortOptions,
  tripDays,
  type ItemValue,
  type MapPin,
  type OptionSort,
  type Section,
  type SectionKey,
  type TripItem,
  type TripPlan,
  type TripStatus,
} from "@/lib/travel/plan";
import { deleteTripAction } from "../actions";
import { ItemForm, ItemPhoto, card, danger, ghost, inputClass, newId, primary, shownValue, useChange } from "./parts";
import { MapLegend, TripMap } from "./TripMap";

type Details = { title: string; status: TripStatus; destination: string; startsOn: string; endsOn: string };

const MAP_KEYS: SectionKey[] = ["options", "spots", "stays", "places"];
const TRIP_TABS = [
  { key: "gate", label: "Gate" },
  { key: "overview", label: "Overview" },
  { key: "lodging", label: "Lodging" },
  { key: "transit", label: "Transit" },
  { key: "cafes", label: "Cafes" },
  { key: "gyms", label: "Gyms" },
  { key: "music", label: "Music" },
  { key: "prep", label: "Trip-prep checklist" },
  { key: "budget", label: "Budget" },
  { key: "itinerary", label: "Itinerary" },
  { key: "places", label: "Places" },
  { key: "essentials", label: "Essentials" },
  { key: "videos", label: "Videos" },
] as const;
type TripTab = (typeof TRIP_TABS)[number]["key"];

export function itemHref(slug: string, section: SectionKey, id: string) {
  return `/travel/${slug}/${section}/${id}`;
}

export function TripClient({
  slug,
  details,
  plan,
  today,
}: {
  slug: string;
  details: Details;
  plan: TripPlan;
  today: string;
}) {
  const [activeTab, setActiveTab] = useState<TripTab>("gate");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const totals = budgetTotals(plan);
  const docs = documentsReady(plan);
  const warnings = documentWarnings(plan, details, today);
  const counts = (key: SectionKey) => plan.sections[key].length;
  const pins = mapPins(plan);
  const days = tripDays(plan, details);
  // One option in focus (Tom, 2026-11-26: Japan): it becomes the big card at the top instead of a list.
  const focus = plan.sections.options.length === 1 ? plan.sections.options[0] : null;
  const sections = SECTIONS.filter((section) => !(focus && section.key === "options"));
  const tiles = [
    { label: "Budget planned", value: totals.planned ? formatMoney(totals.planned) : "Not set" },
    { label: "Spent so far", value: formatMoney(totals.actual) || "$0" },
    { label: "Booked legs and stays", value: formatMoney(totals.booked) || "$0" },
    { label: "Documents ready", value: `${docs.ready} of ${docs.total}` },
    {
      label: "Needs covered",
      value: `${plan.sections.needs.filter((item) => item.covered === true).length} of ${counts("needs")}`,
    },
    {
      label: "Home checklist",
      value: `${plan.sections.home.filter((item) => item.done === true).length} of ${counts("home")} done`,
    },
    {
      label: "Money steps",
      value: `${plan.sections.money.filter((item) => item.done === true).length} of ${counts("money")} done`,
    },
  ];
  const progressTiles = focus ? tiles.filter((tile) => tile.label !== "Budget planned") : tiles;
  const focusTotal = totals.planned > 0 ? totals.planned : focus ? optionTotal(focus, days) : null;
  const renderSections = (keys: SectionKey[], tableLayout = false) =>
    sections.filter((section) => keys.includes(section.key)).map((section) => (
      <SectionBlock
        key={section.key}
        slug={slug}
        section={section}
        items={plan.sections[section.key]}
        days={days}
        tableLayout={tableLayout}
        missing={
          (AUTO_PHOTO_SECTIONS.has(section.key) ? itemsWithoutPhoto(plan, section.key).length : 0) +
          itemsWithoutPin(plan, section.key).length
        }
      />
    ));
  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TRIP_TABS.findIndex((tab) => tab.key === activeTab);
    const nextIndex = event.key === "ArrowRight"
      ? (currentIndex + 1) % TRIP_TABS.length
      : event.key === "ArrowLeft"
        ? (currentIndex - 1 + TRIP_TABS.length) % TRIP_TABS.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? TRIP_TABS.length - 1
            : -1;
    if (nextIndex < 0) return;
    const nextTab = TRIP_TABS[nextIndex];
    if (!nextTab) return;
    event.preventDefault();
    setActiveTab(nextTab.key);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="p-4 sm:p-8">
      {needsJapanSwitch(plan, details.destination) ? <JapanSwitch slug={slug} /> : null}
      <div
        role="tablist"
        aria-label={`${details.title} trip tabs`}
        onKeyDown={handleTabKeyDown}
        className="-mx-4 mt-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:-mx-8 sm:px-8"
      >
        {TRIP_TABS.map((tab, index) => {
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(node) => { tabRefs.current[index] = node; }}
              id={`trip-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="trip-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.key)}
              className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium ${selected ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <section id="trip-panel" role="tabpanel" aria-labelledby={`trip-tab-${activeTab}`} tabIndex={0} className="pt-5">
        {activeTab === "overview" ? (
          <>
            {focus ? (
              <>
                <FocusCard
                  slug={slug}
                  option={focus}
                  days={days}
                  tripTitle={details.title}
                  total={focusTotal}
                  totalLabel={totals.planned > 0 ? "Planned trip budget" : "Flight + monthly stay estimate"}
                />
                <TripHeader slug={slug} details={details} summary={plan.summary} days={plan.days} compact />
              </>
            ) : (
              <TripHeader slug={slug} details={details} summary={plan.summary} days={plan.days} />
            )}
            <section className="mt-5" aria-labelledby="trip-progress-title">
              <h2 id="trip-progress-title" className="text-lg font-semibold text-slate-900">Trip progress</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {progressTiles.map((tile) => (
                  <div key={tile.label} className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xs text-slate-500">{tile.label}</p>
                    <p className="mt-1 text-lg font-semibold text-slate-900">{tile.value}</p>
                  </div>
                ))}
              </div>
            </section>
            <DeleteTrip slug={slug} />
          </>
        ) : null}

        {activeTab === "gate" ? (
          <>
            <MoneySteps slug={slug} plan={plan} details={details} />
          </>
        ) : null}

        {activeTab === "prep" ? (
          <>
            {warnings.length ? (
              <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">Check these documents</p>
                <ul className="mt-1 list-disc pl-5">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                {sections.some((section) => section.key === "documents") ? (
                  <button type="button" className="mt-2 underline" onClick={() => setActiveTab("essentials")}>Go to Documents</button>
                ) : null}
              </div>
            ) : null}
            <TripPrepChecklist slug={slug} plan={plan} today={today} />
          </>
        ) : null}
        {activeTab === "budget" ? renderSections(["budget"], true) : null}
        {activeTab === "itinerary" ? renderSections(["itinerary"]) : null}
        {activeTab === "lodging" ? renderSections(["stays"]) : null}
        {activeTab === "transit" ? renderSections(["travel"]) : null}
        {activeTab === "cafes" ? (
          <KindSpots slug={slug} plan={plan} days={days} tab="cafes" title="Cafes" blurb="Places to open the laptop: cafes, lounges and coworking." />
        ) : null}
        {activeTab === "gyms" ? (
          <KindSpots slug={slug} plan={plan} days={days} tab="gyms" title="Gyms" blurb="Where to train: lifting gyms, BJJ and Muay Thai." />
        ) : null}
        {activeTab === "music" ? (
          <KindSpots slug={slug} plan={plan} days={days} tab="music" title="Music" blurb="Jam sessions, open mics and blues shows." />
        ) : null}
        {activeTab === "places" ? (
          <>
            {renderSections(["options", "places"])}
            <details id="map" className="mt-6 rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <summary className="ui-focus-ring cursor-pointer text-sm font-semibold text-slate-800">Map</summary>
              <div className="mt-4">
                <TripMap pins={pins} hrefFor={(pin: MapPin) => itemHref(slug, pin.section, pin.id)} />
                <MapLegend sections={MAP_KEYS.filter((key) => pins.some((pin) => pin.section === key))} />
              </div>
            </details>
          </>
        ) : null}
        {activeTab === "essentials" ? renderSections(["documents", "needs", "entry", "home"], true) : null}
        {activeTab === "videos" ? renderSections(["videos"]) : null}
      </section>
    </div>
  );
}

function TripHeader({
  slug,
  details,
  summary,
  days,
  compact = false,
}: {
  slug: string;
  details: Details;
  summary: string;
  days: number;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useChange(slug);
  const dates =
    details.startsOn || details.endsOn ? `${details.startsOn || "?"} to ${details.endsOn || "?"}` : `Dates not set · ${days} days`;

  if (!editing) {
    if (compact) {
      return (
        <details className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-3">
          <summary className="ui-focus-ring cursor-pointer text-sm font-semibold text-slate-800">Trip details and edit</summary>
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-slate-900">{details.title}</p>
              <span className="text-sm text-slate-500">{TRIP_STATUS_LABELS[details.status]}</span>
              <button type="button" className={ghost} onClick={() => setEditing(true)}>Edit</button>
            </div>
            <p className="mt-1 text-sm text-slate-600">{details.destination || "Place not picked yet"} · {dates}</p>
            {summary ? <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-700">{summary}</p> : null}
          </div>
        </details>
      );
    }
    return (
      <div className="mt-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">{details.title}</h1>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            {TRIP_STATUS_LABELS[details.status]}
          </span>
          <button type="button" className={ghost} onClick={() => setEditing(true)}>
            Edit
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {details.destination || "Place not picked yet"} · {dates}
        </p>
        {summary ? <p className="mt-3 max-w-3xl whitespace-pre-line text-sm text-slate-700">{summary}</p> : null}
      </div>
    );
  }

  return (
    <form
      className={`${card} mt-2 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2`}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(
          {
            kind: "details",
            details: {
              title: form.get("title"),
              status: form.get("status"),
              destination: form.get("destination"),
              startsOn: form.get("startsOn"),
              endsOn: form.get("endsOn"),
              summary: form.get("summary"),
              days: form.get("days"),
            },
          },
          () => setEditing(false),
        );
      }}
    >
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Trip name
        <input name="title" required maxLength={120} defaultValue={details.title} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Status
        <select name="status" defaultValue={details.status} className={inputClass}>
          {TRIP_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TRIP_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Where
        <input name="destination" maxLength={120} defaultValue={details.destination} className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Starts
          <input type="date" name="startsOn" defaultValue={details.startsOn} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Ends
          <input type="date" name="endsOn" defaultValue={details.endsOn} className={inputClass} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Length in days (used until dates are set)
        <input type="number" name="days" min={1} max={365} required defaultValue={days} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-slate-700 sm:col-span-2">
        What this trip is
        <textarea name="summary" rows={3} maxLength={5000} defaultValue={summary} className={inputClass} />
      </label>
      {error ? <p className="text-sm text-red-700 sm:col-span-2">{error}</p> : null}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>
          Save
        </button>
        <button type="button" className={ghost} onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** One tap to turn a trip from the old five-place starter into the Japan trip (Tom, 2026-11-26). */
function JapanSwitch({ slug }: { slug: string }) {
  const { pending, error, run } = useChange(slug);
  return (
    <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">This trip still has an earlier plan.</p>
      <p className="mt-1">
        Switch it to the Japan plan (Tokyo, then Kyoto and Osaka): removes the earlier places and their spots, and loads
        the Japan budget, documents and entry rules. Your ticks, your own budget lines and anything you spent stay.
      </p>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
      <button type="button" className={`${primary} mt-3`} disabled={pending} onClick={() => run({ kind: "switchToJapan" })}>
        {pending ? "Switching…" : "Switch to Japan"}
      </button>
    </div>
  );
}

/** The trip's one option as a quiet hero: place, total and one clear way in. */
function FocusCard({
  slug,
  option,
  days,
  tripTitle,
  total,
  totalLabel,
}: {
  slug: string;
  option: TripItem;
  days: number;
  tripTitle: string;
  total: number | null;
  totalLabel: string;
}) {
  const section = SECTIONS.find((candidate) => candidate.key === "options")!;
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm" aria-label="Japan trip">
      <ItemPhoto item={option} section={section} tall />
      <div className="p-5 sm:p-8">
        <p className="text-sm text-slate-500">{tripTitle} · {days} days</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{String(option.place ?? "")}</h1>
        {total !== null ? (
          <div className="mt-5">
            <p className="text-xs text-slate-500">{totalLabel} · {days} days</p>
            <p className="mt-0.5 text-3xl font-semibold tracking-tight text-slate-950">{formatMoney(total)}</p>
          </div>
        ) : null}
        <p className="mt-2 text-sm text-slate-600">Tokyo first, then Kyoto and Osaka.</p>
        <Link href={itemHref(slug, "options", option.id)} className={`${primary} mt-5 inline-flex items-center normal-case tracking-normal`}>
          Open your Japan plan <span aria-hidden="true" className="ml-2">→</span>
        </Link>
      </div>
    </section>
  );
}

/** Debts and money tasks in attack order, plus the fund and the target date (Tom, 2026-11-30). */
function MoneySteps({ slug, plan, details }: { slug: string; plan: TripPlan; details: Details }) {
  const router = useRouter();
  const { pending, error, run } = useChange(slug);
  const steps = plan.sections.money;
  const done = steps.filter((item) => item.done === true).length;
  const fundTarget = budgetTotals(plan).planned;
  const target = details.startsOn || details.endsOn ? `${details.startsOn || "?"} to ${details.endsOn || "?"}` : "";

  return (
    <section className="mb-6" aria-labelledby="money-steps-title">
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="money-steps-title" className="text-sm font-semibold text-slate-900">Money steps, in order</h2>
          <span className="text-xs text-slate-500">{done} of {steps.length} done</span>
        </div>
        <p className="mt-2 text-sm text-slate-700">
          Target date: {target
            ? <strong className="font-semibold text-slate-900"><time>{target}</time></strong>
            : <span className="text-amber-800">not set yet — set it under Trip details and edit</span>}
        </p>
        <p className="mt-1 text-sm text-slate-700">
          Japan fund (USAA savings){fundTarget ? <> · trip budget <strong className="font-semibold text-slate-900">{formatMoney(fundTarget)}</strong></> : null}
        </p>
      </div>
      {steps.length ? (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="w-8 px-2 py-2 font-semibold text-slate-500">#</th>
                <th scope="col" className="w-[46%] px-2 py-2 font-semibold text-slate-500">Step</th>
                <th scope="col" className="px-2 py-2 font-semibold text-slate-500">Amount</th>
                <th scope="col" className="px-2 py-2 font-semibold text-slate-500">Done</th>
                <th scope="col" className="px-2 py-2 font-semibold text-slate-500">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {steps.map((item, index) => (
                <tr key={`money-${item.id}`} className="h-10 align-middle">
                  <td className="px-2 py-1 text-slate-400">{index + 1}</td>
                  <th scope="row" className="px-2 py-1 font-normal">
                    <Link href={itemHref(slug, "money", item.id)} title={String(item.step ?? "Untitled step")} className="ui-focus-ring block truncate font-medium text-slate-900 hover:underline">
                      {String(item.step ?? "Untitled step")}
                    </Link>
                    {typeof item.notes === "string" && item.notes ? (
                      <span className="block truncate font-normal text-slate-500">{item.notes}</span>
                    ) : null}
                  </th>
                  <td className="whitespace-nowrap px-2 py-1 text-slate-600">
                    {typeof item.amount === "number" ? formatMoney(item.amount) : <span aria-label="No amount">—</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1">
                    <label className="inline-flex items-center gap-1.5 text-slate-700">
                      <input
                        type="checkbox"
                        checked={item.done === true}
                        disabled={pending}
                        aria-label={`Mark ${String(item.step ?? "step")} done`}
                        onChange={(event) => run(
                          { kind: "save", section: "money", item: { ...item, done: event.target.checked } },
                          () => router.refresh(),
                        )}
                      />
                      {item.done === true ? "Done" : "To do"}
                    </label>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-slate-600">
                    {typeof item.due === "string" && item.due ? <time dateTime={item.due}>{shortDate(item.due)}</time> : <span aria-label="No date">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-4">
          <p className="text-sm text-slate-600">No money steps on this trip yet.</p>
          <button type="button" className={`${primary} mt-3`} disabled={pending} onClick={() => run({ kind: "loadMoney" }, () => router.refresh())}>
            {pending ? "Loading…" : "Load the money steps"}
          </button>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}

function TripPrepChecklist({ slug, plan, today }: { slug: string; plan: TripPlan; today: string }) {
  const router = useRouter();
  const { pending, error, run } = useChange(slug);
  const documents = plan.sections.documents;
  const homeTasks = plan.sections.home;
  const total = documents.length + homeTasks.length;
  const done = documents.filter((item) => item.status === "Have it" || item.status === "Not needed").length +
    homeTasks.filter((item) => item.done === true).length;

  return (
    <section className="mt-4" aria-labelledby="trip-prep-title">
      {total ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200 text-sm normal-case tracking-normal text-slate-900">
                <th colSpan={3} className="px-2 py-2.5 font-semibold">
                  <div className="flex items-center justify-between gap-3">
                    <h2 id="trip-prep-title">Trip-prep checklist</h2>
                    <span className="text-xs font-normal text-slate-500">{done} of {total} ready</span>
                  </div>
                </th>
              </tr>
              <tr className="border-b border-slate-200">
                <th scope="col" className="w-[54%] px-2 py-2 font-semibold">Item</th>
                <th scope="col" className="w-[26%] px-2 py-2 font-semibold">Status</th>
                <th scope="col" className="w-[20%] px-2 py-2 font-semibold">Due / expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {documents.map((item) => {
                const expires = typeof item.expires === "string" ? item.expires : "";
                const expired = Boolean(expires && expires < today && item.status !== "Not needed");
                const date = typeof item.due === "string" && item.due ? item.due : expires;
                return (
                  <tr key={`document-${item.id}`} className="h-10 align-middle">
                    <th scope="row" className="px-2 py-1 font-normal">
                      <Link href={itemHref(slug, "documents", item.id)} title={String(item.document ?? "Untitled document")} className="ui-focus-ring block truncate font-medium text-slate-900 hover:underline">
                        {String(item.document ?? "Untitled document")}
                      </Link>
                    </th>
                    <td className="whitespace-nowrap px-2 py-1">
                      <span className={`inline-flex max-w-full whitespace-nowrap rounded-full px-2 py-0.5 font-medium ${expired ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                        {expired ? "Expired" : String(item.status || "Set status")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1 text-slate-600">
                      {date ? <time dateTime={date}>{shortDate(date)}</time> : <span aria-label="No date">—</span>}
                    </td>
                  </tr>
                );
              })}
              {homeTasks.map((item) => (
                <tr key={`home-${item.id}`} className="h-10 align-middle">
                  <th scope="row" className="px-2 py-1 font-normal">
                    <Link href={itemHref(slug, "home", item.id)} title={String(item.task ?? "Untitled task")} className="ui-focus-ring block truncate font-medium text-slate-900 hover:underline">
                      {String(item.task ?? "Untitled task")}
                    </Link>
                  </th>
                  <td className="whitespace-nowrap px-2 py-1">
                    <label className="inline-flex items-center gap-1.5 text-slate-700">
                      <input
                        type="checkbox"
                        checked={item.done === true}
                        disabled={pending}
                        aria-label={`Mark ${String(item.task ?? "task")} done`}
                        onChange={(event) => run(
                          { kind: "save", section: "home", item: { ...item, done: event.target.checked } },
                          () => router.refresh(),
                        )}
                      />
                      {item.done === true ? "Done" : "To do"}
                    </label>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-slate-600">
                    {typeof item.due === "string" && item.due ? <time dateTime={item.due}>{shortDate(item.due)}</time> : <span aria-label="No date">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="trip-prep-title" className="text-sm font-semibold text-slate-900">Trip-prep checklist</h2>
            <span className="text-xs text-slate-500">{done} of {total} ready</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">Your trip-prep checklist is clear.</p>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}

function shortDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(`${value}T12:00:00`));
}

/** One day-to-day tab (Cafes, Gyms, Music): the spots of its kinds, filed under those kinds. */
function KindSpots({
  slug,
  plan,
  days,
  tab,
  title,
  blurb,
}: {
  slug: string;
  plan: TripPlan;
  days: number;
  tab: keyof typeof DAY_TAB_KINDS;
  title: string;
  blurb: string;
}) {
  const kinds = DAY_TAB_KINDS[tab];
  const section = SECTIONS.find((candidate) => candidate.key === "spots")!;
  const items = plan.sections.spots.filter((item) => (kinds as readonly string[]).includes(String(item.kind ?? "")));
  const missing =
    items.filter((item) => !item.photo).length +
    items.filter(
      (item) => (typeof item.lat !== "number" || typeof item.lng !== "number") && item.kind !== "Getting around",
    ).length;
  return (
    <SectionBlock
      slug={slug}
      section={{ ...section, title, blurb }}
      items={items}
      days={days}
      missing={missing}
      defaults={{ kind: kinds[0] }}
    />
  );
}

function SectionBlock({
  slug,
  section,
  items,
  days,
  missing,
  tableLayout = false,
  defaults,
}: {
  slug: string;
  section: Section;
  items: TripItem[];
  days: number;
  missing: number;
  tableLayout?: boolean;
  /** Prefilled values for the add form (a day tab files new spots under its kind). */
  defaults?: Record<string, ItemValue>;
}) {
  const [adding, setAdding] = useState<string | null>(null);
  const [sort, setSort] = useState<OptionSort>("mine");
  const [only, setOnly] = useState("");
  const isOptions = section.key === "options";
  const isSpots = section.key === "spots";
  const spotOptions = isSpots ? [...new Set(items.map((item) => String(item.option ?? "")).filter(Boolean))] : [];
  const shown = isOptions
    ? sortOptions(items, sort, days)
    : isSpots && only
      ? items.filter((item) => item.option === only)
      : items;
  const { pending, error, run } = useChange(slug);
  const totals =
    section.key === "budget"
      ? {
          planned: items.reduce((sum, item) => sum + (typeof item.planned === "number" ? item.planned : 0), 0),
          actual: items.reduce((sum, item) => sum + (typeof item.actual === "number" ? item.actual : 0), 0),
        }
      : null;

  return (
    <section id={section.key} className="mt-8 scroll-mt-20" aria-labelledby={`${section.key}-title`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id={`${section.key}-title`} className="text-lg font-semibold text-slate-900">
            {section.title}
          </h2>
          {!tableLayout ? <p className="text-sm text-slate-500">{section.blurb}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {section.key === "needs" && items.length === 0 ? (
            <button type="button" className={ghost} disabled={pending} onClick={() => run({ kind: "standingNeeds" })}>
              Add my usual needs
            </button>
          ) : null}
          {missing > 0 ? (
            <button type="button" className={ghost} disabled={pending} onClick={() => run({ kind: "fill", section: section.key })}>
              {pending ? "Looking…" : "Find photos and pins"}
            </button>
          ) : null}
          {adding ? null : (
            <button type="button" className={ghost} onClick={() => setAdding(newId())}>
              Add {section.itemLabel}
            </button>
          )}
        </div>
      </div>
      {totals && !tableLayout ? (
        <p className="mt-2 text-sm text-slate-700">
          Planned <strong>{formatMoney(Math.round(totals.planned * 100) / 100)}</strong> · Actual{" "}
          <strong>{formatMoney(Math.round(totals.actual * 100) / 100)}</strong>
        </p>
      ) : null}
      {isOptions && items.length > 1 ? (
        <details className="mt-3 text-sm text-slate-600">
          <summary className="ui-focus-ring w-fit cursor-pointer rounded-full px-2 py-1">Sort options</summary>
          <label className="mt-2 flex max-w-sm items-center gap-2">
            <span className="shrink-0">Order</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as OptionSort)} className={`${inputClass} w-auto`}>
              {(Object.keys(OPTION_SORTS) as OptionSort[]).map((key) => (
                <option key={key} value={key}>{OPTION_SORTS[key]}</option>
              ))}
            </select>
          </label>
        </details>
      ) : null}
      {isSpots && spotOptions.length > 1 ? (
        <details className="mt-3 text-sm text-slate-600">
          <summary className="ui-focus-ring w-fit cursor-pointer rounded-full px-2 py-1">Filter day-to-day spots</summary>
          <label className="mt-2 flex max-w-sm items-center gap-2">
            <span className="shrink-0">Place</span>
            <select value={only} onChange={(event) => setOnly(event.target.value)} className={`${inputClass} w-auto`}>
              <option value="">All options</option>
              {spotOptions.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </details>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}

      {tableLayout ? (
        section.key === "budget" ? (
          <BudgetTable
            slug={slug}
            items={shown}
            planned={totals?.planned ?? 0}
            actual={totals?.actual ?? 0}
            empty={!items.length && !adding}
          />
        ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200">
                <th scope="col" className="w-[30%] px-2 py-2 font-semibold">Item</th>
                <th scope="col" className="w-[48%] px-2 py-2 font-semibold">Details</th>
                <th scope="col" className="w-[22%] px-2 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((item) => (
                <SectionTableRow
                  key={`${item.id}:${JSON.stringify(item)}`}
                  slug={slug}
                  section={section}
                  item={item}
                  pending={pending}
                  onToggle={(key, value) => run({ kind: "save", section: section.key, item: { ...item, [key]: value } })}
                />
              ))}
              {items.length === 0 && !adding ? (
                <tr><td colSpan={3} className="px-2 py-4 text-center text-slate-500">Nothing here yet.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        )
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((item) => (
            <ItemCard
              // Keyed on the saved values so a checkbox's instant tick resets once the server answers.
              key={`${item.id}:${JSON.stringify(item)}`}
              slug={slug}
              section={section}
              item={item}
              total={isOptions ? optionTotal(item, days) : null}
              days={days}
              pending={pending}
              onToggle={(key, value) => run({ kind: "save", section: section.key, item: { ...item, [key]: value } })}
            />
          ))}
          {items.length === 0 && !adding ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Nothing here yet.
            </p>
          ) : null}
        </div>
      )}
      {adding ? (
        <div className="mt-3">
          <ItemForm
            key={adding}
            section={section}
            item={{ id: adding, ...defaults }}
            pending={pending}
            onCancel={() => setAdding(null)}
            onSave={(next) => run({ kind: "save", section: section.key, item: next }, () => setAdding(null))}
          />
        </div>
      ) : null}
    </section>
  );
}

function moneyCell(value: unknown) {
  return typeof value === "number" ? formatMoney(value) : "—";
}

function BudgetTable({
  slug,
  items,
  planned,
  actual,
  empty,
}: {
  slug: string;
  items: TripItem[];
  planned: number;
  actual: number;
  empty: boolean;
}) {
  const plannedTotal = formatMoney(Math.round(planned * 100) / 100) || "$0";
  const actualTotal = formatMoney(Math.round(actual * 100) / 100) || "$0";
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200">
            <th scope="col" className="px-2 py-2 font-semibold">Item</th>
            <th scope="col" className="hidden px-2 py-2 font-semibold sm:table-cell">Category</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">Planned</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">Actual</th>
            <th scope="col" className="hidden px-2 py-2 font-semibold md:table-cell">Notes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => {
            const title = String(item.item ?? "Untitled item");
            const category = String(item.category || "");
            const notes = typeof item.notes === "string" ? item.notes : "";
            return (
              <tr key={`${item.id}:${JSON.stringify(item)}`} className="h-10 align-middle">
                <th scope="row" className="max-w-[40vw] px-2 py-1 font-normal sm:max-w-none">
                  <Link
                    href={itemHref(slug, "budget", item.id)}
                    title={title}
                    className="ui-focus-ring block truncate font-medium text-slate-900 hover:underline"
                  >
                    {title}
                  </Link>
                  {category ? <p className="truncate text-slate-500 sm:hidden">{category}</p> : null}
                </th>
                <td className="hidden whitespace-nowrap px-2 py-1 text-slate-600 sm:table-cell">{category || "—"}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-900">{moneyCell(item.planned)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-900">{moneyCell(item.actual)}</td>
                <td className="hidden max-w-0 truncate px-2 py-1 text-slate-500 md:table-cell" title={notes || undefined}>
                  {notes || <span aria-label="No notes">—</span>}
                </td>
              </tr>
            );
          })}
          {empty ? (
            <tr>
              <td colSpan={5} className="px-2 py-4 text-center text-slate-500">Nothing here yet.</td>
            </tr>
          ) : null}
        </tbody>
        {empty ? null : (
          <tfoot>
            <tr className="border-t border-slate-200 text-slate-900">
              <th scope="row" className="px-2 py-2 font-semibold">Total</th>
              <td className="hidden sm:table-cell" />
              <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums">{plannedTotal}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums">{actualTotal}</td>
              <td className="hidden md:table-cell" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** A short card: photo, name, a few facts. The whole card opens the item's own page. */
function SectionTableRow({
  slug,
  section,
  item,
  pending,
  onToggle,
}: {
  slug: string;
  section: Section;
  item: TripItem;
  pending: boolean;
  onToggle: (key: string, value: boolean) => void;
}) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const title = String(item[section.heading] ?? "Untitled item");
  const facts = section.summary.flatMap((key) => {
    const field = section.fields.find((candidate) => candidate.key === key);
    const shown = field ? shownValue(field, item[key] ?? null) : null;
    return field && shown !== null ? [`${field.label}: ${shown}`] : [];
  });
  const checks = section.fields.filter((field) => field.type === "check");

  return (
    <tr className="h-10 align-middle">
      <th scope="row" className="px-2 py-1 font-normal">
        <Link
          href={itemHref(slug, section.key, item.id)}
          title={title}
          className="ui-focus-ring block truncate font-medium text-slate-900 hover:underline"
        >
          {title}
        </Link>
      </th>
      <td className="max-w-0 truncate px-2 py-1 text-slate-600" title={facts.join(" · ")}>
        {facts.length ? facts.join(" · ") : "—"}
      </td>
      <td className="whitespace-nowrap px-2 py-1">
        {checks.length ? (
          <div className="flex items-center gap-3">
            {checks.map((field) => (
              <label key={field.key} className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={ticked[field.key] ?? item[field.key] === true}
                  disabled={pending}
                  onChange={(event) => {
                    const value = event.target.checked;
                    setTicked((current) => ({ ...current, [field.key]: value }));
                    onToggle(field.key, value);
                  }}
                />
                {field.label}
              </label>
            ))}
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
    </tr>
  );
}

function ItemCard({
  slug,
  section,
  item,
  total,
  days,
  pending,
  onToggle,
}: {
  slug: string;
  section: Section;
  item: TripItem;
  total: number | null;
  days: number;
  pending: boolean;
  onToggle: (key: string, value: boolean) => void;
}) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const facts = section.summary.flatMap((key) => {
    const field = section.fields.find((candidate) => candidate.key === key);
    const shown = field ? shownValue(field, item[key] ?? null) : null;
    return field && shown !== null ? [{ field, shown }] : [];
  });
  const checks = section.fields.filter((field) => field.type === "check");
  return (
    <div className={`${card} relative overflow-hidden transition hover:border-slate-400`}>
      <ItemPhoto item={item} section={section} />
      <div className="p-4">
        <Link
          href={itemHref(slug, section.key, item.id)}
          className="ui-focus-ring font-semibold text-slate-900 after:absolute after:inset-0 after:content-['']"
        >
          {String(item[section.heading] ?? "")}
        </Link>
        {total !== null ? (
          <p className="mt-1 text-sm text-slate-700">
            Total for {days} days: <strong className="text-base text-slate-900">{formatMoney(total)}</strong>
          </p>
        ) : null}
        {facts.length ? (
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
            {facts.map(({ field, shown }) => (
              <div key={field.key}>
                <dt className="inline text-slate-500">{field.label}: </dt>
                <dd className="inline text-slate-800">{shown}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {checks.length ? (
          <div className="relative z-10 mt-2 flex flex-wrap gap-3">
            {checks.map((field) => (
              <label key={field.key} className="flex items-center gap-1.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={ticked[field.key] ?? item[field.key] === true}
                  disabled={pending}
                  onChange={(event) => {
                    const value = event.target.checked;
                    setTicked((current) => ({ ...current, [field.key]: value }));
                    onToggle(field.key, value);
                  }}
                />
                {field.label}
              </label>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DeleteTrip({ slug }: { slug: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <details className="mt-10 border-t border-slate-200 pt-4">
      <summary className="ui-focus-ring w-fit cursor-pointer rounded-full px-3 py-2 text-sm text-slate-500">Trip actions</summary>
      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-sm text-slate-700">Delete this trip and everything on its page?</p>
          <button
            type="button"
            className={danger}
            disabled={pending}
            onClick={() => startTransition(() => deleteTripAction(slug))}
          >
            Delete trip
          </button>
          <button type="button" className={ghost} onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      ) : (
        <button type="button" className={`${ghost} mt-2`} onClick={() => setConfirming(true)}>
          Delete trip
        </button>
      )}
    </details>
  );
}
