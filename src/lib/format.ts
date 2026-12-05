/** Follower counts for display: 3409 -> "3.4K", 47986 -> "48K", 1250000 -> "1.3M". */
export const formatFollowers = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
};

/**
 * The AI's match_score is a percentile: where the creator ranks among all ~33.5k creators (100 = the very top).
 * Shown as "Top 0.01%" rather than "100%", so it isn't read as a perfect fit.
 */
export const topShare = (percentile: number): string => {
  const top = Math.max(100 - Number(percentile || 0), 0.01);
  return `Top ${top < 0.1 ? top.toFixed(2) : top < 1 ? top.toFixed(1) : Math.round(top)}%`;
};

/** A creator's real photo, or null. Imported dataset creators only have random stock faces (pravatar.cc),
 *  which repeat and are not them, so the UI shows their initial instead. */
export const realPhoto = (url: string | null | undefined): string | null =>
  url && !/(^|\/\/)i\.pravatar\.cc\//i.test(url) ? url : null;

/** Gallery size the AI ranks against. */
export const GALLERY_SIZE = 33546;

/**
 * A creator's place among all ~33.5k creators, from the AI's percentile (0-100, 100 = best).
 * The percentile is rounded, so two neighbours can map to the same place: for a list already ordered
 * best-first, each place is kept at least one below the previous one.
 */
export const ranksOf = (percentiles: number[]): number[] => {
  let prev = 0;
  return percentiles.map((p) => {
    const est = Math.round(((100 - Math.min(100, Math.max(0, Number(p) || 0))) / 100) * GALLERY_SIZE) + 1;
    prev = Math.max(est, prev + 1);
    return prev;
  });
};
