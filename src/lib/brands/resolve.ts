import { prisma } from "@/lib/prisma";
import { fixBrandLogo } from "./logo-fix";
import { BrandStatus } from "@prisma/client";
import { mergeToolLinks, visibleToolLinks } from "@/lib/brands/tools";
import { resolveAppBrandByHostname } from "@/lib/brands/repository";

const BRAND_THEME_SELECT = {
  lightColor: true,
  darkColor: true,
  accentColor: true,
  backgroundColor: true,
  foregroundColor: true,
  monthlyReviewRequestsGoal: true,
  reviewOpenRateGoal: true,
  reviewFiveStarRateGoal: true,
  monthlyOffersSentGoal: true,
  monthlyOffersAcceptedGoal: true,
  logoUrl: true,
  logoMarkUrl: true,
  logoDarkUrl: true,
  logoMarkDarkUrl: true,
  sidebarLogoType: true,
  logoAlt: true,
  mode: true,
  themePreset: true,
  supportEmail: true,
  proposalFeaturedVideoUrl: true,
  proposalFeaturedImageUrl: true,
  proposalLightColor: true,
  proposalAccentColor: true,
  accentForegroundColor: true,
} as const;

const DEV_FALLBACK_SLUG = process.env.DEV_BRAND_SLUG ?? "bookkeeping-conroe";

const BRAND_SELECT = {
  id: true,
  slug: true,
  name: true,
  status: true,
  theme: {
    select: BRAND_THEME_SELECT,
  },
  toolLinks: {
    select: { key: true, label: true, url: true, sortOrder: true },
    orderBy: { sortOrder: "asc" as const },
  },
} as const;

export type ResolvedBrand = NonNullable<Awaited<ReturnType<typeof resolveBrand>>>;

async function loadResolvedBrand(brandId: string, userId?: string) {
  const [brand, membership] = await Promise.all([
    prisma.brand.findUnique({
      where: { id: brandId },
      select: BRAND_SELECT,
    }),
    userId
      ? prisma.brandMembership.findUnique({
          where: { brandId_userId: { brandId, userId } },
          select: {
            id: true,
            role: true,
            status: true,
            accountType: true,
            canAccessTickets: true,
            canUseFocus: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!brand || brand.status === BrandStatus.DELETED) return null;

  const { toolLinks: storedToolLinks, ...brandFields } = fixBrandLogo(brand);
  return {
    brand: {
      ...brandFields,
      toolLinks: visibleToolLinks(mergeToolLinks(storedToolLinks, brandFields.slug)),
    },
    membership,
  };
}

export async function resolveBrandById(brandId: string, userId: string) {
  return loadResolvedBrand(brandId, userId);
}

export async function resolveBrand(hostname: string | null, userId: string) {
  let brandId: string | null = null;

  if (hostname) {
    brandId = (await resolveAppBrandByHostname(hostname))?.id ?? null;
  }

  if (!brandId && process.env.NODE_ENV === "development") {
    const fallback = await prisma.brand.findUnique({
      where: { slug: DEV_FALLBACK_SLUG },
      select: { id: true, status: true },
    });
    if (fallback?.status === BrandStatus.ACTIVE) {
      brandId = fallback.id;
    }
  }

  if (!brandId) return null;
  return loadResolvedBrand(brandId, userId);
}

export async function resolvePublicBrand(hostname: string | null) {
  let brandId: string | null = null;

  if (hostname) {
    brandId = (await resolveAppBrandByHostname(hostname))?.id ?? null;
  }

  if (!brandId && process.env.NODE_ENV === "development") {
    const fallback = await prisma.brand.findUnique({
      where: { slug: DEV_FALLBACK_SLUG },
      select: { id: true, status: true },
    });
    if (fallback?.status === BrandStatus.ACTIVE) {
      brandId = fallback.id;
    }
  }

  if (!brandId) return null;

  const brand = await prisma.brand.findUnique({
    where: { id: brandId },
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      theme: { select: BRAND_THEME_SELECT },
      toolLinks: {
        select: { key: true, label: true, url: true, sortOrder: true },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!brand || brand.status !== BrandStatus.ACTIVE) return null;

  const { toolLinks: storedToolLinks, ...brandFields } = fixBrandLogo(brand);
  return {
    ...brandFields,
    toolLinks: visibleToolLinks(mergeToolLinks(storedToolLinks, brandFields.slug)),
  };
}
