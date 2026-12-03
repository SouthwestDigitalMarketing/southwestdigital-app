"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, LockKeyhole, Sparkles, Thermometer, Trophy } from "lucide-react";

/**
 * The funnel step list from the dashboard's "Next sales actions" card, shared so other
 * funnels (Speaking, Tom 2026-12-03) look and work the same: a thermometer that warms
 * step by step (step 4 shakes, step 5 is a lock), the count under the name, and a tap
 * that opens the step's items, each linking to its own page.
 */
export type FunnelItem = {
  id: string;
  name: string;
  sub?: string | null;
  right?: ReactNode;
  href: string;
};

export type FunnelStage = {
  id: string;
  /** 1-5 sets the thermometer heat; anything else gets a plain dot. */
  number: number;
  name: string;
  /** Under the name, e.g. "3 leads". */
  countLabel: string;
  /** Right of the name, e.g. "$1,000/mo" or "1 due today". */
  right?: ReactNode;
  items: FunnelItem[];
};

const HEAT = [
  { label: "Cold", color: "#3b82f6" },
  { label: "Cool", color: "#06b6d4" },
  { label: "Warm", color: "#eab308" },
  { label: "Hot", color: "#ef4444" },
  { label: "Secured", color: "#16a34a" },
];

export function RankMarker({ rank, trophy = false }: { rank: number; trophy?: boolean }) {
  const medalColors = ["#d4a017", "#8b95a1", "#b87333"];
  if (trophy && rank <= 3) {
    const color = medalColors[rank - 1];
    return (
      <span className="inline-flex w-6 shrink-0 items-center justify-center" aria-label={`Rank ${rank}`} title={`Rank ${rank}`}>
        <Trophy size={17} strokeWidth={2.4} fill={color} color={color} />
      </span>
    );
  }
  return (
    <span
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold tabular-nums text-slate-600"
      aria-label={`Rank ${rank}`}
      title={`Rank ${rank}`}
    >
      {rank}
    </span>
  );
}

function StageIcon({ number }: { number: number }) {
  const heat = HEAT[number - 1];
  if (!heat) return <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center" aria-hidden="true"><span className="h-2.5 w-2.5 rounded-full bg-slate-400" /></span>;
  if (number === 5) return <LockKeyhole size={23} strokeWidth={2.2} className="shrink-0" style={{ color: heat.color }} aria-hidden="true" />;
  const hot = number === 4;
  return (
    <span className={`relative h-7 w-7 shrink-0 ${hot ? "lead-thermometer-hot" : ""}`} aria-hidden="true">
      <Thermometer size={26} strokeWidth={2.2} style={{ color: heat.color }} />
      <span className="absolute bottom-[5px] left-1/2 w-[7px] -translate-x-1/2 rounded-full" style={{ height: 7, backgroundColor: heat.color }} />
      {number > 1 ? (
        <span
          className="absolute bottom-[9px] left-1/2 w-[3px] -translate-x-1/2 rounded-full"
          style={{ height: `${hot ? 12 : (number - 1) * 3}px`, backgroundColor: heat.color }}
        />
      ) : null}
      {hot ? <Sparkles size={11} className="lead-thermometer-spark absolute -right-0.5 -top-1 text-amber-300" /> : null}
    </span>
  );
}

export function FunnelStages({ stages, emptyText, initialOpenId = null }: { stages: FunnelStage[]; emptyText: string; initialOpenId?: string | null }) {
  const [expandedStageId, setExpandedStageId] = useState<string | null>(initialOpenId);
  return (
    <ul className="divide-y divide-slate-100">
      {stages.map((stage) => {
        const expanded = expandedStageId === stage.id;
        return (
          <li key={stage.id}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpandedStageId(expanded ? null : stage.id)}
              className="flex min-h-12 w-full items-center justify-between gap-3 px-1 py-2.5 text-left"
            >
              <span className="flex min-w-0 items-center gap-2">
                <StageIcon number={stage.number} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{stage.name}</span>
                  <span className="block text-xs text-slate-400">{stage.countLabel}</span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {stage.right !== undefined ? <span className="text-sm font-semibold tabular-nums text-slate-800">{stage.right}</span> : null}
                <ChevronDown size={16} className={`text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </span>
            </button>
            {expanded ? (
              stage.items.length > 0 ? (
                <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/70 px-2">
                  {stage.items.map((item, index) => (
                    <li key={item.id}>
                      <Link href={item.href} className="flex min-h-12 w-full items-center justify-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-white">
                        <RankMarker rank={index + 1} />
                        <span className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-sm font-medium text-slate-800">{item.name}</span>
                          {item.sub ? <span className="block truncate text-xs text-slate-400">{item.sub}</span> : null}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1 text-right text-sm font-semibold tabular-nums text-slate-700">
                          {item.right}
                          <ChevronRight size={15} className="text-slate-400" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-slate-100 bg-slate-50/70 px-3 py-3 text-sm text-slate-500">{emptyText}</p>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
