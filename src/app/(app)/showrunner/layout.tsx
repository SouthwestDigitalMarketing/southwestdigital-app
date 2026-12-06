import { SectionTabs, SwipeBetweenTabs, type SectionTab } from "@/components/SectionTabs";

// Showrunner and YouTube are one process (Tom, 2026-11-21); /youtube/* redirects here (next.config.ts).
// Tabs (Tom, 2026-12-05, video phases page): Overview, Series, Journeys (2026-12-06), Videos, Reports (last, 2026-12-06). Leads and Ideas left the tab bar;
// their routes still work.
const TABS: SectionTab[] = [
  // Overview (Tom, 2026-11-25): This Week and This Month became one tab with a Week / Month / Year toggle.
  { label: "Overview", href: "/showrunner", exact: true, also: ["/showrunner/new", "/showrunner/plan", "/showrunner/videos", "/showrunner/week", "/showrunner/month", "/showrunner/metrics", "/showrunner/production"] },
  { label: "Series", href: "/showrunner/series", also: ["/showrunner/new-series", "/showrunner/studio"] },
  // Videos (Tom, 2026-11-25; named Editor at first): pick an episode to change; the editing tools come later.
  // Journeys (Tom, 2026-12-06): the storylines, each a hero's journey of videos; New video starts here.
  { label: "Journeys", href: "/showrunner/journeys", also: ["/showrunner/storylines", "/showrunner/start"] },
  { label: "Videos", href: "/showrunner/editor", also: ["/showrunner/video"] },
  { label: "Reports", href: "/showrunner/reports" },
];

export default function ShowrunnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} label="Showrunner" />
      <SwipeBetweenTabs tabs={TABS}>{children}</SwipeBetweenTabs>
    </>
  );
}
