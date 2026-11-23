// Returns { curStart, curEnd, prevStart, prevEnd } as ISO strings for the given range.
// Also returns daysCount (number of calendar days in the window).
function getDateRange(range) {
  const now = new Date();
  const end = now.toISOString();

  const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 365;

  const curStart = new Date(now.getTime() - days * 86400 * 1000).toISOString();
  const prevStart = new Date(now.getTime() - days * 2 * 86400 * 1000).toISOString();

  return { curStart, curEnd: end, prevStart, prevEnd: curStart, daysCount: days };
}

function deltaPct(value, previous) {
  if (!previous) return null;
  return Math.round(((value - previous) / previous) * 1000) / 10;
}

function makeMeta(range, siteId) {
  return {
    generated_at: new Date().toISOString(),
    range,
    site_id: siteId || 'football-analytics',
    currency: 'eur',
  };
}

module.exports = { getDateRange, deltaPct, makeMeta };
