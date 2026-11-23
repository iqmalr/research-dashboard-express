const { deltaPct, split, makeMeta } = require('../helpers');
const { getTimeline, getWindow, sum } = require('../timeline');
const { cmsState } = require('../cmsState');

// Fixed shares. Ids and names below are made up; only the tables and columns are real.
const TEMPLATES = [['landing', 0.3], ['article', 0.28], ['player-profile', 0.2], ['club-profile', 0.12], ['legal', 0.06], ['pricing', 0.04]];
const ENTITIES = [['page', 0.62], ['component', 0.18], ['template', 0.09], ['layout', 0.06], ['redirect', 0.05]];
const ACTIONS = [['update', 0.64], ['publish', 0.17], ['create', 0.13], ['delete', 0.06]];
const MIMES = [['image/webp', 0.46, 0.22], ['image/jpeg', 0.3, 0.3], ['image/png', 0.14, 0.2], ['image/svg+xml', 0.07, 0.01], ['application/pdf', 0.03, 0.27]];
const REDIRECTS_DISABLED = 3;

const zero = () => ({ value: 0, previous: 0, delta_pct: null });
const pair = (value, previous) => ({ value, previous, delta_pct: deltaPct(value, previous) });

function emptyResponse(range, site) {
  return {
    meta: makeMeta(range, site),
    totals: { pages: 0, pages_published: 0, pages_draft: 0, templates: 0, layouts: 0, components: 0, languages: 0, media_files: 0, media_bytes: 0, redirects_enabled: 0, redirects_disabled: 0 },
    period: { revisions: zero(), audit_events: zero(), media_uploads: zero() },
    series: { activity: [] },
    breakdowns: { pages_by_status: [], pages_by_locale: [], pages_by_template: [], revisions_by_entity: [], audit_by_action: [], media_by_type: [], redirects_by_status: [] },
  };
}

function generate(range, site, simulate) {
  if (simulate === 'empty') return emptyResponse(range, site);

  const tl = getTimeline();
  const w = getWindow(tl, range);
  const st = cmsState(tl); // same numbers as /content
  const uploads = (idxs) => idxs.reduce((s, i) => s + st.uploadsOn(i), 0);

  const pages = st.pagesPublished + st.pagesDraft;
  const revisions = pair(sum(tl, w.cur, 'revisions'), sum(tl, w.prev, 'revisions'));
  const audit = pair(sum(tl, w.cur, 'edits'), sum(tl, w.prev, 'edits')); // same as /content period.edits
  const mediaUploads = pair(uploads(w.cur), uploads(w.prev));

  const byTemplate = split(pages, TEMPLATES.map((t) => t[1]));
  const byEntity = split(revisions.value, ENTITIES.map((e) => e[1]));
  const byAction = split(audit.value, ACTIONS.map((a) => a[1]));
  const mimeFiles = split(st.mediaFiles, MIMES.map((m) => m[1]));
  const mimeBytes = split(st.mediaBytes, MIMES.map((m) => m[2]));
  const redirects = split(st.redirectsEnabled + REDIRECTS_DISABLED, [0.8, 0.2]);

  const data = {
    meta: makeMeta(range, site),
    totals: {
      pages,
      pages_published: st.pagesPublished,
      pages_draft: st.pagesDraft,
      templates: TEMPLATES.length,
      layouts: 3,
      components: 24 + Math.floor(tl.T / 60),
      languages: st.pagesByLocale.length,
      media_files: st.mediaFiles,
      media_bytes: st.mediaBytes,
      redirects_enabled: st.redirectsEnabled,
      redirects_disabled: REDIRECTS_DISABLED,
    },
    period: { revisions, audit_events: audit, media_uploads: mediaUploads },
    series: {
      activity: w.buckets.map((b) => ({
        date: b.label,
        revisions: sum(tl, b.idxs, 'revisions'),
        audit_events: sum(tl, b.idxs, 'edits'),
        media_uploads: uploads(b.idxs),
      })),
    },
    breakdowns: {
      pages_by_status: [
        { status: 'published', count: st.pagesPublished },
        { status: 'draft', count: st.pagesDraft },
      ],
      pages_by_locale: st.pagesByLocale.map((l) => ({ ...l, total: l.published + l.draft })),
      pages_by_template: TEMPLATES.map((t, i) => ({ template_id: t[0], pages: byTemplate[i] })),
      revisions_by_entity: ENTITIES.map((e, i) => ({ entity: e[0], count: byEntity[i] })),
      audit_by_action: ACTIONS.map((a, i) => ({ action: a[0], count: byAction[i] })),
      media_by_type: MIMES.map((m, i) => ({ mime: m[0], files: mimeFiles[i], bytes: mimeBytes[i] })),
      redirects_by_status: [
        { status: '301', count: redirects[0] },
        { status: '302', count: redirects[1] },
      ],
    },
  };

  if (simulate === 'schema_change') {
    data.totals.pages_live = data.totals.pages_published;
    delete data.totals.pages_published;
    delete data.breakdowns.pages_by_locale;
  }

  return data;
}

module.exports = { generate };
