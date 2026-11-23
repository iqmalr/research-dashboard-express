// Current CMS state shared by /content and /cms, so a number that shows up in
// both endpoints (pages, media, redirects) is always the same.
const { stableRand, split } = require('./helpers');

const LOCALES = [['en', 0.5], ['fr', 0.3], ['es', 0.2]];

function cmsState(tl) {
  const t = tl.T; // days since epoch
  const today = tl.days[t].date;
  const mediaAt = (day) => 200 + Math.floor(Math.max(day, 0) / 5);

  const pagesPublished = 60 + Math.floor(t / 25);
  const pagesDraft = 8 + Math.floor(stableRand('drafts', today) * 6);
  const mediaFiles = mediaAt(t);
  const fracs = LOCALES.map((l) => l[1]);
  const pub = split(pagesPublished, fracs);
  const draft = split(pagesDraft, fracs);

  return {
    pagesPublished,
    pagesDraft,
    mediaFiles,
    mediaBytes: mediaFiles * 4 * 1024 * 1024,
    redirectsEnabled: 16 + Math.floor(t / 90),
    pagesByLocale: LOCALES.map((l, i) => ({ locale: l[0], published: pub[i], draft: draft[i] })),
    // Files uploaded on day index i: the growth of the media library that day.
    uploadsOn: (i) => mediaAt(i) - mediaAt(i - 1),
  };
}

module.exports = { cmsState, LOCALES };
