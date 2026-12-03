"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, DollarSign } from "lucide-react";
import { FunnelStages, RankMarker } from "@/components/FunnelStages";
import type { PastDueEntry } from "@/lib/ar/matchArCustomers";

export type MrrClient = {
  id: string;
  name: string;
  company: string | null;
  mrr: number;
};

export type PipelineMrrPipeline = {
  id: string;
  key: string;
  name: string;
  basis?: "monthly" | "one_time";
  stages: Array<{
    id: string;
    number: number;
    name: string;
    items: Array<{ id: string; name: string; company: string | null; value: number }>;
  }>;
};

function fmtMoney(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function GoalProgressBar({ value, goal, label }: { value: number; goal: number | null; label: string }) {
  if (!goal || goal <= 0) return null;
  const pct = Math.max(0, Math.min(100, (value / goal) * 100));
  return (
    <div
      role="progressbar"
      aria-label={`${label} progress`}
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={Math.min(value, goal)}
      title={`${fmtMoney(value)} of ${fmtMoney(goal)} goal`}
      className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100"
      style={{ background: "linear-gradient(90deg, #ef4444 0%, #f59e0b 52%, #22c55e 100%)" }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 transition-[width]"
        style={{
          width: `${100 - pct}%`,
          background: "#f1f5f9",
        }}
      />
    </div>
  );
}

export function MrrStatCard({
  label,
  value,
  current,
  clients,
  starting = [],
  mismatches = 0,
  pastDueById,
  syncedAsOf,
  goal,
}: {
  label: string;
  value: string;
  current: number;
  clients: MrrClient[];
  /** Monthly agreements signed but not started yet; not in the total. */
  starting?: Array<MrrClient & { startDate: string }>;
  /** Clients whose service tags and records disagree (listed on /dashboard/revenue). */
  mismatches?: number;
  pastDueById: Record<string, PastDueEntry>;
  syncedAsOf: string | null;
  goal: number | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative flex flex-col rounded-xl border border-slate-200 bg-white p-3 sm:col-span-2 sm:p-6 lg:col-span-1">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label={open ? "Hide client breakdown" : "Show client breakdown"}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="min-w-0">
          <span className="flex min-w-0 items-start gap-1.5 text-slate-400">
            <DollarSign size={14} className="mt-0.5 shrink-0" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              {label}
            </span>
          </span>
          <span
            className="mt-1 block text-2xl font-semibold tabular-nums sm:mt-2 sm:text-3xl"
            style={{ color: "var(--text-primary)" }}
          >
            {value}
          </span>
          {starting.length > 0 ? (
            <span className="mt-0.5 block text-xs text-slate-500">
              + {fmtMoney(starting.reduce((sum, client) => sum + client.mrr, 0))}/mo signed, starting
            </span>
          ) : null}
          {mismatches > 0 ? (
            <span className="mt-0.5 block text-xs font-semibold text-amber-700">
              {mismatches} mismatch{mismatches === 1 ? "" : "es"} between tags and records
            </span>
          ) : null}
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="mt-2 border-t border-slate-100 pt-2">
          {clients.length > 0 ? (
            <ul className="mt-1 divide-y divide-slate-100">
              {clients.map((client, index) => {
                const rank = index + 1;
                const pastDue = pastDueById[client.id];
                return (
                  <li key={client.id}>
                    <Link
                      href={`/contacts/${client.id}`}
                      className="flex items-center justify-between gap-2 px-1 py-2.5"
                    >
                      <RankMarker rank={rank} trophy />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">
                          {client.name}
                        </span>
                        {client.company ? (
                          <span className="block truncate text-xs text-slate-400">{client.company}</span>
                        ) : null}
                        {pastDue?.pastDue ? (
                          <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] font-semibold text-rose-600">
                            {pastDue.aging.days30 > 0 ? <span>1–30d {fmtMoney(pastDue.aging.days30)}</span> : null}
                            {pastDue.aging.days60 > 0 ? <span>31–60d {fmtMoney(pastDue.aging.days60)}</span> : null}
                            {pastDue.aging.days90 > 0 ? <span>61–90d {fmtMoney(pastDue.aging.days90)}</span> : null}
                            {pastDue.aging.over90 > 0 ? <span>90+d {fmtMoney(pastDue.aging.over90)}</span> : null}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`shrink-0 text-sm font-semibold tabular-nums ${pastDue?.pastDue ? "text-rose-700" : "text-slate-900"}`}
                      >
                        {fmtMoney(client.mrr)}/mo
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-1 py-2 text-sm text-slate-500">No active monthly service records.</p>
          )}
          {starting.length > 0 ? (
            <>
              <p className="px-1 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Signed, starting
              </p>
              <ul className="divide-y divide-slate-100">
                {starting.map((client) => (
                  <li key={`${client.id}-${client.startDate}`}>
                    <Link href={`/contacts/${client.id}`} className="flex items-center justify-between gap-2 px-1 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">{client.name}</span>
                        <span className="block truncate text-xs text-slate-400">
                          Starts {new Date(`${client.startDate}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-500">{fmtMoney(client.mrr)}/mo</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {syncedAsOf ? (
            <p className="px-1 pt-1 text-[11px] text-slate-400">
              Collections as of {new Date(syncedAsOf).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </p>
          ) : null}
        </div>
      ) : null}
      <GoalProgressBar value={current} goal={goal} label="Monthly recurring revenue" />
      {open ? (
        <Link
          href="/dashboard/revenue"
          className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          Detail
          <ChevronRight size={16} className="text-slate-400" />
        </Link>
      ) : null}
    </div>
  );
}

export function PipelineMrrStatCard({
  pipelineKey,
  stages,
  goal,
  basis = "monthly",
}: {
  pipelineKey: string;
  goal: number | null;
  basis?: "monthly" | "one_time";
  stages: Array<{
    id: string;
    number: number;
    name: string;
    items: Array<{ id: string; name: string; company: string | null; value: number }>;
  }>;
}) {
  const [open, setOpen] = useState(false);
  const allLeads = stages.flatMap((stage) => stage.items);
  const leadsWithMrr = allLeads.filter((lead) => lead.value > 0);
  const totalMrr = leadsWithMrr.reduce((sum, lead) => sum + lead.value, 0);
  const unit = basis === "monthly" ? "/mo" : "";
  const valueLabel = basis === "monthly" ? "MRR" : "value";

  return (
    <div className="relative flex flex-col rounded-xl border border-slate-200 bg-white p-3 sm:col-span-2 sm:p-6 lg:col-span-1">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label={open ? `Hide lead ${valueLabel} breakdown` : `Show lead ${valueLabel} breakdown`}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="min-w-0">
          <span className="flex min-w-0 items-start gap-1.5 text-slate-400">
            <DollarSign size={14} className="mt-0.5 shrink-0" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              {basis === "monthly" ? "Estimated monthly value" : "Estimated one-time value"} · {leadsWithMrr.length.toLocaleString("en-US")} lead{leadsWithMrr.length === 1 ? "" : "s"}
            </span>
          </span>
          <span className="mt-1 block text-2xl font-semibold tabular-nums sm:mt-2 sm:text-3xl" style={{ color: "var(--text-primary)" }}>
            ${totalMrr.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}{unit}
          </span>
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <p className="px-1 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Next sales actions
          </p>
          <FunnelStages
            emptyText="No leads in this stage."
            stages={stages.map((stage) => {
              const stageMrr = stage.items.reduce((sum, lead) => sum + Math.max(0, lead.value), 0);
              const money = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}${unit}`;
              return {
                id: stage.id,
                number: stage.number,
                name: stage.name,
                countLabel: `${stage.items.length} lead${stage.items.length === 1 ? "" : "s"}`,
                right: stage.items.length === 0 ? `$0${unit}` : stageMrr > 0 ? money(stageMrr) : `${basis === "monthly" ? "MRR" : "Value"} not set`,
                items: [...stage.items]
                  .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name))
                  .map((lead) => ({
                    id: lead.id,
                    name: lead.name,
                    sub: lead.company,
                    href: `/leads/${encodeURIComponent(lead.id)}`,
                    right: lead.value > 0 ? money(lead.value) : `${basis === "monthly" ? "MRR" : "Value"} not set`,
                  })),
              };
            })}
          />
        </div>
      ) : null}
      {basis === "monthly" ? <GoalProgressBar value={totalMrr} goal={goal} label="Lead MRR" /> : null}
      {open ? (
        <Link
          href={`/pipeline/${encodeURIComponent(pipelineKey)}`}
          className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          Detail
          <ChevronRight size={16} className="text-slate-400" />
        </Link>
      ) : null}
    </div>
  );
}
