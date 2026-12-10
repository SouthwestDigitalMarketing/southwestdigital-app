import { SectionTabs, type SectionTab } from "@/components/SectionTabs";

const TABS: SectionTab[] = [
  { label: "Overview", href: "/music", exact: true },
  // The songs, and the people we ask about them (Tom, 2026-11-28).
  // Named lists for each kind of night, and the songs on them (Tom, 2026-12-10).
  { label: "Set lists", href: "/music/lists" },
  { label: "Songs", href: "/music/songs" },
  { label: "Wedding", href: "/music/set-list" },
  { label: "People", href: "/music/people" },
];

export default function MusicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} label="Music" />
      {children}
    </>
  );
}
