import type { Report } from '@/generated/prisma/client';
import { getBillingAccess, getWebsiteBillingScope } from '@/lib/load';
import type { Auth } from '@/lib/types';
import { getWebsite } from '@/queries/prisma';
import { canViewWebsite } from './website';

async function hasReportBillingAccess(report: Report) {
  if (!process.env.CLOUD_MODE) {
    return true;
  }

  const website = await getWebsite(report.websiteId);

  return !!website && !(await getBillingAccess(await getWebsiteBillingScope(website))).isPastDue;
}

export async function canViewReport(auth: Auth, report: Report | null) {
  if (!report) {
    return false;
  }

  if (auth.user?.isAdmin) {
    return true;
  }

  // The creator keeps direct access only while they can still view the website.
  if (
    auth.user?.id === report.userId &&
    (await canViewWebsite({ user: auth.user }, report.websiteId))
  ) {
    return hasReportBillingAccess(report);
  }

  return !!auth.user && !!(await canViewWebsite(auth, report.websiteId));
}
