import { SectionTabs, SwipeBetweenTabs, type SectionTab } from "@/components/SectionTabs";

// Speaking (Tom, 2026-12-05): three tabs, upcoming engagements first. A group's own page
// (opportunities/[id]) sits outside this folder and keeps its own tabs.
const TABS: SectionTab[] = [
  { label: "Calendar", href: "/speaking", exact: true },
  { label: "Funnel", href: "/speaking/funnel" },
  { label: "Presentations", href: "/speaking/presentations" },
];

export default function SpeakingTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} label="Speaking" />
      <SwipeBetweenTabs tabs={TABS}>{children}</SwipeBetweenTabs>
    </>
  );
}
