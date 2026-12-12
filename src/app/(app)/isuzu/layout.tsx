import { SectionTabs, type SectionTab } from "@/components/SectionTabs";

// The Rodeo we own (Tom, 2026-12-12): upkeep coming up, repairs, upgrades.
const TABS: SectionTab[] = [
  { label: "Maintenance", href: "/isuzu/maintenance" },
  { label: "Repairs", href: "/isuzu/repairs" },
  { label: "Upgrades", href: "/isuzu/upgrades" },
];

export default function IsuzuLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} label="Isuzu" />
      {children}
    </>
  );
}
