import "server-only";
import {
  BrandRole,
  BrandStatus,
  DomainPurpose,
  DomainStatus,
  MembershipStatus,
  PlatformRole,
  UserStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeBrandAccess } from "./access";
import { normalizeHostname } from "./hostname";
import { COMPANY_HOME_BRAND_SLUG } from "./active-brand";
import { fixBrandLogo } from "./logo-fix";

const brandSummarySelect = {
  id: true,
  slug: true,
  name: true,
  status: true,
  theme: {
    select: {
      logoUrl: true,
      logoAlt: true,
      lightColor: true,
      darkColor: true,
      accentColor: true,
      backgroundColor: true,
      foregroundColor: true,
      supportEmail: true,
    },
  },
} as const;

export type BrandSummary = {
  id: string;
  slug: string;
  name: string;
  status: BrandStatus;
  theme: {
    logoUrl: string | null;
    logoAlt: string | null;
    lightColor: string;
    darkColor: string | null;
    accentColor: string;
    backgroundColor: string;
    foregroundColor: string;
    supportEmail: string | null;
  } | null;
};

export async function resolveAppBrandByHostname(
  rawHostname: string | null | undefined,
): Promise<BrandSummary | null> {
  const hostname = normalizeHostname(rawHostname);
  if (!hostname) return null;

  const domain = await prisma.brandDomain.findFirst({
    where: {
      hostname,
      purpose: DomainPurpose.APP,
      status: DomainStatus.VERIFIED,
      brand: { status: BrandStatus.ACTIVE },
    },
    select: { brand: { select: brandSummarySelect } },
  });

  return fixBrandLogo(domain?.brand ?? null);
}

export async function getAccessibleBrands(userId: string): Promise<BrandSummary[]> {
  const memberships = await prisma.brandMembership.findMany({
    where: {
      userId,
      status: MembershipStatus.ACTIVE,
      brand: { status: BrandStatus.ACTIVE },
    },
    select: { brand: { select: brandSummarySelect } },
    orderBy: { brand: { name: "asc" } },
  });

  return memberships.map(({ brand }) => brand);
}

/** Platform-host entry uses BKC as its underlying data scope; the dashboard shows Lochside totals. */
export async function getCompanyHomeBrand(): Promise<BrandSummary | null> {
  return prisma.brand.findFirst({
    where: { slug: COMPANY_HOME_BRAND_SLUG, status: BrandStatus.ACTIVE },
    select: brandSummarySelect,
  });
}

export async function getBrandAccessDecision(input: {
  brandId: string;
  userId: string;
  userStatus: UserStatus;
  platformRole: PlatformRole;
  minimumRole?: BrandRole;
}) {
  const brand = await prisma.brand.findUnique({
    where: { id: input.brandId },
    select: {
      status: true,
      memberships: {
        where: { userId: input.userId },
        select: { role: true, status: true },
        take: 1,
      },
    },
  });

  return authorizeBrandAccess({
    userStatus: input.userStatus,
    platformRole: input.platformRole,
    brandStatus: brand?.status ?? BrandStatus.DELETED,
    membership: brand?.memberships[0] ?? null,
    minimumRole: input.minimumRole,
  });
}
