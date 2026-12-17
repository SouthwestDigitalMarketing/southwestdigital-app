import "server-only";
import { AuditActorType, BrandStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AGENT_THEME_FIELDS, changedFields, type AgentChange } from "./agent-settings";

const SELECT = Object.fromEntries(AGENT_THEME_FIELDS.map((field) => [field, true])) as Record<(typeof AGENT_THEME_FIELDS)[number], true>;

/** The brand's current settings that the door covers. */
export async function readAgentSettings(slug: string) {
  const brand = await prisma.brand.findFirst({
    where: { slug, status: { not: BrandStatus.DELETED } },
    select: { id: true, slug: true, name: true, theme: { select: SELECT } },
  });
  if (!brand) return null;
  return { brand: brand.slug, name: brand.name, settings: brand.theme ?? null };
}

/** Apply an agent's change: one transaction, an audit record, and the fields that changed (from/to). */
export async function applyAgentChange(change: AgentChange) {
  return prisma.$transaction(async (tx) => {
    const brand = await tx.brand.findFirst({
      where: { slug: change.brand, status: { not: BrandStatus.DELETED } },
      select: { id: true, name: true, theme: { select: SELECT } },
    });
    if (!brand) throw new Error("That brand was not found.");
    const changes = changedFields((brand.theme ?? {}) as Record<string, unknown>, change.set);
    if (change.dryRun || Object.keys(changes).length === 0) return { saved: false, changes };
    await tx.brandTheme.upsert({
      where: { brandId: brand.id },
      create: { brandId: brand.id, logoAlt: `${brand.name} logo`, ...change.set },
      update: change.set,
    });
    await tx.auditEvent.create({
      data: {
        brandId: brand.id,
        actorType: AuditActorType.SYSTEM,
        action: "brand.theme.updated_by_agent",
        resourceType: "BrandTheme",
        resourceId: brand.id,
        metadata: { agent: change.agent, reason: change.reason, changes: changes as never },
      },
    });
    return { saved: true, changes };
  });
}
