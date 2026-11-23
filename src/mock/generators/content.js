const { stableRand, deltaPct, makeMeta } = require('../helpers');
const { getTimeline, getWindow, sum } = require('../timeline');
const { cmsState } = require('../cmsState');

// Football analytics specific catalog definitions. `perDay` = items added per day.
const CATALOG_DEFS = [
  { key: 'players', name: 'Players', baseItems: 900, perDay: 0.3, visibleFrac: 0.94 },
  { key: 'clubs', name: 'Clubs', baseItems: 300, perDay: 0.02, visibleFrac: 0.97 },
  { key: 'leagues', name: 'Leagues', baseItems: 40, perDay: 0.004, visibleFrac: 1.0 },
  { key: 'matches', name: 'Matches', baseItems: 2000, perDay: 6, visibleFrac: 0.86 },
];

function emptyResponse(range, site) {
  return {
    meta: makeMeta(range, site),
    totals: { pages_published: 0, pages_draft: 0, media_files: 0, media_bytes: 0, redirects_enabled: 0 },
    period: { edits: { value: 0, previous: 0, delta_pct: null } },
    series: { edits: [] },
    breakdowns: { pages_by_locale: [], catalogs: [] },
  };
}

function generate(range, site, simulate) {
  if (simulate === 'empty') return emptyResponse(range, site);

  const tl = getTimeline();
  const w = getWindow(tl, range);
  const now = tl.days[tl.T];
  const t = tl.T; // days since epoch

  // Current state: grows slowly with time, never depends on range. Shared with /cms.
  const { pagesPublished, pagesDraft, mediaFiles, mediaBytes, redirectsEnabled, pagesByLocale } = cmsState(tl);

  const editsValue = sum(tl, w.cur, 'edits');
  const editsPrev = sum(tl, w.prev, 'edits');

  const catalogs = CATALOG_DEFS.map((c) => {
    const items = c.baseItems + Math.floor(t * c.perDay);
    // players/matches sync often; leagues less so
    const r = stableRand(`sync:${c.key}`, now.date);
    const hours = c.key === 'leagues' ? 8 + Math.floor(r * 24) : Math.floor(r * 5);
    return {
      catalog_key: c.key,
      catalog_name: c.name,
      items,
      visible: Math.round(items * c.visibleFrac),
      last_synced_at: new Date(Date.now() - hours * 3600 * 1000).toISOString(),
      hours_since_sync: hours,
    };
  });

  const data = {
    meta: makeMeta(range, site),
    totals: {
      pages_published: pagesPublished,
      pages_draft: pagesDraft,
      media_files: mediaFiles,
      media_bytes: mediaBytes,
      redirects_enabled: redirectsEnabled,
    },
    period: {
      edits: { value: editsValue, previous: editsPrev, delta_pct: deltaPct(editsValue, editsPrev) },
    },
    series: {
      edits: w.buckets.map((b) => ({ date: b.label, count: sum(tl, b.idxs, 'edits') })),
    },
    breakdowns: { pages_by_locale: pagesByLocale, catalogs },
  };

  if (simulate === 'schema_change') {
    data.totals.pages_live = data.totals.pages_published;
    delete data.totals.pages_published;
    delete data.breakdowns.pages_by_locale;
  }

  return data;
}

module.exports = { generate };
