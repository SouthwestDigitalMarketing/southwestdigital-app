import { SectionTabs, SwipeBetweenTabs, type SectionTab } from "@/components/SectionTabs";

// Speaking (Tom, 2026-12-02): Today opens first; Donna's views are Today, Calendar and Results.
const TABS: SectionTab[] = [
  { label: "Today", href: "/speaking", exact: true },
  { label: "Opportunities", href: "/speaking/opportunities" },
  { label: "Calendar", href: "/speaking/calendar" },
  { label: "Results", href: "/speaking/results" },
];

export default function SpeakingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} label="Speaking" />
      <SwipeBetweenTabs tabs={TABS}>{children}</SwipeBetweenTabs>
    </>
  );
}
