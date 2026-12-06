import { THREAD_INFO, type Thread } from "@/lib/showrunner/editorial";

/** Thread colours from the review deck: Mission blue, Craft green, Evolution amber. */
const STYLE: Record<Thread, string> = {
  mission: "bg-blue-50 text-blue-800",
  craft: "bg-emerald-50 text-emerald-800",
  evolution: "bg-amber-50 text-amber-900",
};

export function ThreadPills({ threads, nowrap = false }: { threads: Thread[]; nowrap?: boolean }) {
  if (!threads.length) return null;
  return (
    <span className={`flex gap-1 ${nowrap ? "flex-nowrap" : "flex-wrap"}`}>
      {threads.map((thread) => (
        <span key={thread} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STYLE[thread]}`}>
          {THREAD_INFO[thread].name}
        </span>
      ))}
    </span>
  );
}
