import { cacheLife, cacheTag } from 'next/cache';
import { connectToDatabase } from '@/lib/mongodb';
import { Portfolio } from '@/models/Portfolio';
import type { PortfolioState } from '@/context/PortfolioContext';

export const PORTFOLIO_TAG = 'portfolio';

/**
 * Active portfolio for the public website, read on the server and cached.
 * - The first visitor (or the build) fills the cache, everyone after that gets the data
 *   inside the HTML itself - no client-side fetch, no blank page.
 * - Admin saves call revalidateTag(PORTFOLIO_TAG) so changes show up immediately.
 * - If the database cannot be reached it returns null and the client fetches the data itself.
 */
export async function getCachedPortfolio(): Promise<PortfolioState | null> {
  'use cache';
  cacheTag(PORTFOLIO_TAG);
  // stale >= 5 min keeps this data inside the prerendered static shell (Next excludes shorter values)
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });

  try {
    await connectToDatabase();
    const doc =
      (await Portfolio.findOne({ isActive: true }).sort({ createdAt: -1 }).lean()) ||
      (await Portfolio.findOne().sort({ createdAt: -1 }).lean());
    // JSON round-trip turns ObjectId/Date values into plain serializable data
    return doc ? (JSON.parse(JSON.stringify(doc)) as PortfolioState) : null;
  } catch (err) {
    // Never throw from here: an error inside a cached function would fail the build.
    // Returning null makes the client fall back to fetching /api/portfolio (old behaviour),
    // and the cache refreshes itself on the next revalidation.
    console.error('getCachedPortfolio failed:', err);
    return null;
  }
}
