// A fake history of the product, one record per UTC day since EPOCH.
//
// Every daily value is a pure function of its date, so a given day always has
// the same numbers no matter when it is requested. Totals are running sums of
// those days. Result: history never changes, totals only move forward, and
// tomorrow adds exactly one new day.
const { stableRand } = require('./helpers');

const DAY = 86400000;
const EPOCH = Date.UTC(2024, 0, 1);
const GROWTH_DAYS = 1055; // rates below are tuned around this many days of history

// Unit prices in cents
const KIND_PRICE = { credit_pack: 2900, report: 5500, report_item: 2500 };
const CREDITS_PER_PACK = 100;
const PLANS = [
  { id: 'pro-month', name: 'Pro', interval: 'month', price: 2900, frac: 0.65, role: 'pro' },
  { id: 'pro-year', name: 'Pro', interval: 'year', price: 29000, frac: 0.14, role: 'pro' },
  { id: 'club-month', name: 'Club', interval: 'month', price: 3600, frac: 0.21, role: 'club' },
];

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// Integer with the given mean, stable per (metric, date).
function count(metric, date, mean) {
  return Math.floor(mean * (0.3 + 1.4 * stableRand(metric, date, 0)) + stableRand(metric, date, 1));
}

// Raw activity of one day. Works for future dates too.
function dayActivity(ms) {
  const date = iso(ms);
  const t = (ms - EPOCH) / DAY;
  if (t < 0) {
    return { date, signups: 0, newSubs: 0, churn: 0, credit_pack: 0, report: 0, report_item: 0, refunds: 0, edits: 0, creditsUsed: 0, revisions: 0 };
  }
  const g = t / GROWTH_DAYS; // 0 at epoch, about 1 today
  const dow = new Date(ms).getUTCDay();
  const weekend = dow === 0 || dow === 6;
  const orderScale = 0.3 + 0.7 * g;
  return {
    date,
    signups: count('signups', date, (0.5 + 1.3 * g) * (weekend ? 0.7 : 1.1)),
    newSubs: count('newSubs', date, 0.25 * (0.6 + 0.8 * g)),
    churn: count('churn', date, 0.15 * (0.5 + g)),
    credit_pack: count('credit_pack', date, 0.65 * orderScale),
    report: count('report', date, 0.37 * orderScale),
    report_item: count('report_item', date, 0.13 * orderScale),
    refunds: count('refunds', date, 0.06),
    edits: count('edits', date, weekend ? 1.5 : 8),
    creditsUsed: count('creditsUsed', date, 60 * orderScale),
    revisions: count('revisions', date, weekend ? 2 : 11),
  };
}

let cache = null;

function getTimeline() {
  const now = new Date();
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const today = iso(todayMs);
  if (cache && cache.today === today) return cache;

  const days = [];
  let accounts = 100;
  let active = 40;
  let everSubscribed = 40;
  let canceled = 0;
  let credits = 12000;

  for (let ms = EPOCH; ms <= todayMs; ms += DAY) {
    const d = dayActivity(ms);
    accounts += d.signups;
    const churn = Math.min(d.churn, active + d.newSubs);
    active += d.newSubs - churn;
    everSubscribed += d.newSubs;
    canceled += churn;
    credits = Math.max(0, credits + d.credit_pack * CREDITS_PER_PACK - d.creditsUsed);

    d.ms = ms;
    d.churn = churn;
    d.orders = d.credit_pack + d.report + d.report_item;
    d.orderRevenue = d.credit_pack * KIND_PRICE.credit_pack + d.report * KIND_PRICE.report + d.report_item * KIND_PRICE.report_item;
    // Roughly one day's worth of the average plan price per active subscription
    d.subRevenue = Math.round(active * 98 * (0.7 + 0.6 * stableRand('subRevenue', d.date)));
    // State at the end of this day
    d.accounts = accounts;
    d.active = active;
    d.everSubscribed = everSubscribed;
    d.canceled = canceled;
    d.credits = credits;
    days.push(d);
  }

  cache = { today, todayMs, days, T: days.length - 1 };
  return cache;
}

const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 };

// Buckets for the series, plus the day indexes of the current and previous period.
// Days: one bucket per day. 12m: one bucket per calendar month (current month so far).
function getWindow(tl, range) {
  const { T, todayMs, days } = tl;
  const valid = (i) => i >= 0 && i <= T;
  const idxOf = (ms) => Math.round((ms - EPOCH) / DAY);

  if (range !== '12m') {
    const n = RANGE_DAYS[range];
    const cur = [];
    const prev = [];
    for (let i = T - n + 1; i <= T; i++) if (valid(i)) cur.push(i);
    for (let i = T - 2 * n + 1; i <= T - n; i++) if (valid(i)) prev.push(i);
    return { buckets: cur.map((i) => ({ label: days[i].date, idxs: [i] })), cur, prev };
  }

  const now = new Date(todayMs);
  const monthIdxs = (monthsAgo) => {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1);
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo + 1, 1);
    const idxs = [];
    for (let i = idxOf(start); i < idxOf(end); i++) if (valid(i)) idxs.push(i);
    return { label: iso(start).slice(0, 7), idxs };
  };
  const buckets = [];
  const prev = [];
  for (let m = 11; m >= 0; m--) buckets.push(monthIdxs(m));
  for (let m = 23; m >= 12; m--) prev.push(...monthIdxs(m).idxs);
  return { buckets, cur: buckets.flatMap((b) => b.idxs), prev };
}

const sum = (tl, idxs, key) => idxs.reduce((s, i) => s + tl.days[i][key], 0);

module.exports = { getTimeline, getWindow, sum, dayActivity, iso, DAY, EPOCH, RANGE_DAYS, KIND_PRICE, CREDITS_PER_PACK, PLANS };
