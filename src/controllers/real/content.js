const { supabase } = require('../../lib/supabase');
const { getDateRange, deltaPct, makeMeta } = require('../../lib/dateRange');

async function getContent(req, res) {
  const range = req.query.range || '30d';
  const site = req.query.site || 'football-analytics';
  const { curStart, curEnd, prevStart, prevEnd, daysCount } = getDateRange(range);

  try {
    // --- Pages totals ---
    const [
      { count: pagesPublished },
      { count: pagesDraft },
      { count: pagesArchived },
      { count: redirectsEnabled },
    ] = await Promise.all([
      supabase.from('cms_pages').select('*', { count: 'exact', head: true }).eq('status', 'published'),
      supabase.from('cms_pages').select('*', { count: 'exact', head: true }).eq('status', 'draft'),
      supabase.from('cms_pages').select('*', { count: 'exact', head: true }).eq('status', 'archived'),
      supabase.from('cms_redirects').select('*', { count: 'exact', head: true }).eq('enabled', true),
    ]);

    // --- Media files ---
    const { count: mediaFolders } = await supabase
      .from('cms_media')
      .select('*', { count: 'exact', head: true });

    // --- Revisions (edits) ---
    const [{ count: editsCur }, { count: editsPrev }] = await Promise.all([
      supabase.from('cms_revisions').select('*', { count: 'exact', head: true })
        .gte('created_at', curStart).lte('created_at', curEnd),
      supabase.from('cms_revisions').select('*', { count: 'exact', head: true })
        .gte('created_at', prevStart).lte('created_at', prevEnd),
    ]);

    // --- Revisions series ---
    const { data: revRows } = await supabase
      .from('cms_revisions')
      .select('created_at')
      .gte('created_at', curStart)
      .lte('created_at', curEnd)
      .order('created_at', { ascending: true });

    const editSeries = bucketByDay(revRows || [], 'created_at', curStart, daysCount);

    // --- Pages by locale ---
    const { data: localeRows } = await supabase
      .from('cms_pages')
      .select('locale')
      .not('locale', 'is', null);

    const localeCounts = groupCount(localeRows || [], 'locale');
    const pagesByLocale = Object.entries(localeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([locale, count]) => ({ locale, count }));

    // --- Catalogs ---
    const { data: catalogs } = await supabase
      .from('catalogs')
      .select('key, name, updated_at');

    const catalogKeys = (catalogs || []).map((c) => c.key);
    const catalogCounts = {};
    if (catalogKeys.length > 0) {
      const { data: allItems } = await supabase
        .from('catalog_items')
        .select('catalog_key, visible_on_site')
        .in('catalog_key', catalogKeys);
      for (const item of allItems || []) {
        if (!catalogCounts[item.catalog_key]) {
          catalogCounts[item.catalog_key] = { total: 0, visible: 0 };
        }
        catalogCounts[item.catalog_key].total++;
        if (item.visible_on_site) catalogCounts[item.catalog_key].visible++;
      }
    }

    const catalogBreakdown = (catalogs || []).map((c) => {
      const counts = catalogCounts[c.key] || { total: 0, visible: 0 };
      const hoursSinceSync = c.updated_at
        ? Math.round((Date.now() - new Date(c.updated_at).getTime()) / 3600000)
        : null;
      return {
        catalog_key: c.key,
        catalog_name: c.name,
        items: counts.total,
        visible: counts.visible,
        last_synced_at: c.updated_at,
        hours_since_sync: hoursSinceSync,
      };
    });

    // --- Languages available ---
    const { data: langRows } = await supabase.from('cms_languages').select('code');
    const languageCount = (langRows || []).length;

    res.json({
      meta: makeMeta(range, site),
      totals: {
        pages_published: pagesPublished || 0,
        pages_draft: pagesDraft || 0,
        pages_archived: pagesArchived || 0,
        media_files: mediaFolders || 0,
        media_bytes: 0,
        redirects_enabled: redirectsEnabled || 0,
        languages: languageCount,
      },
      period: {
        edits: {
          value: editsCur || 0,
          previous: editsPrev || 0,
          delta_pct: deltaPct(editsCur || 0, editsPrev || 0),
        },
      },
      series: { edits: editSeries },
      breakdowns: {
        pages_by_locale: pagesByLocale,
        catalogs: catalogBreakdown,
      },
    });
  } catch (err) {
    console.error('content error:', err);
    res.status(500).json({ error: 'Failed to fetch content stats', detail: err.message });
  }
}

function bucketByDay(rows, field, startIso, daysCount) {
  const counts = {};
  for (const row of rows) {
    const day = row[field].slice(0, 10);
    counts[day] = (counts[day] || 0) + 1;
  }
  const result = [];
  const start = new Date(startIso);
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(start.getTime() + i * 86400 * 1000);
    const day = d.toISOString().slice(0, 10);
    result.push({ date: day, count: counts[day] || 0 });
  }
  return result;
}

function groupCount(rows, field) {
  const counts = {};
  for (const row of rows) {
    const k = row[field] || 'unknown';
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

module.exports = { getContent };
