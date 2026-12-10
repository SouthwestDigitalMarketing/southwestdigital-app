import { SectionTabs, type SectionTab } from "@/components/SectionTabs";

const TABS: SectionTab[] = [
  { label: "Overview", href: "/music", exact: true },
  // The songs, and the people we ask about them (Tom, 2026-11-28).
  { label: "Wedding", href: "/music/set-list" },
  // Named lists for other nights: blues night, Christmas, open mic jam, top 40 (Tom, 2026-12-10).
  { label: "Set lists", href: "/music/lists" },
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
