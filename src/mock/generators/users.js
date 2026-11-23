const { stableRand, deltaPct, round1, split, makeMeta } = require('../helpers');
const { getTimeline, getWindow, sum, RANGE_DAYS, PLANS } = require('../timeline');

const USER_TYPES = [
  ['fan', 0.583], ['player', 0.242], ['agent', 0.086], ['club', 0.059], ['investor', 0.03],
];
// Share of accounts counted as "active" within each range
const ACTIVE_FRAC = { '7d': 0.2, '30d': 0.33, '90d': 0.45, '12m': 0.7 };

// Last 4 complete months as signup cohorts. null = that month hasn't happened yet.
function retention(tl) {
  const now = new Date(tl.todayMs);
  const cohorts = [];
  for (let monthsAgo = 4; monthsAgo >= 1; monthsAgo--) {
    const cohort = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1)).toISOString().slice(0, 7);
    const signups = tl.days.reduce((s, d) => s + (d.date.startsWith(cohort) ? d.signups : 0), 0);
    cohorts.push({
      cohort,
      signups,
      m1_pct: round1(42 + stableRand('ret1', cohort) * 16),
      m2_pct: monthsAgo >= 2 ? round1(30 + stableRand('ret2', cohort) * 12) : null,
      m3_pct: monthsAgo >= 3 ? round1(22 + stableRand('ret3', cohort) * 10) : null,
    });
  }
  return cohorts;
}

function emptyResponse(range, site) {
  return {
    meta: makeMeta(range, site),
    totals: { accounts: 0, active_sessions: 0, paying_accounts: 0 },
    period: {
      signups: { value: 0, previous: 0, delta_pct: null },
      active_accounts: { value: 0, previous: 0, delta_pct: null },
    },
    series: { signups: [] },
    breakdowns: { by_user_type: [], by_role: [], conversion_funnel: [], retention: [] },
  };
}

function generate(range, site, simulate) {
  if (simulate === 'empty') return emptyResponse(range, site);

  const tl = getTimeline();
  const w = getWindow(tl, range);
  const now = tl.days[tl.T];

  const accounts = now.accounts;
  const payingAccounts = now.active; // same number as /revenue totals.active_subscriptions
  const activeSessions = Math.round(accounts * (0.25 + 0.03 * stableRand('sessions', now.date)));

  const signupsValue = sum(tl, w.cur, 'signups');
  const signupsPrev = sum(tl, w.prev, 'signups');

  // Active accounts at a given day: a share of the accounts that existed then.
  const activeAt = (i) => {
    if (i < 0) return 0;
    const d = tl.days[i];
    return Math.round(d.accounts * ACTIVE_FRAC[range] * (0.94 + 0.12 * stableRand(`active:${range}`, d.date)));
  };
  const activeValue = activeAt(tl.T);
  const activePrev = activeAt(tl.T - RANGE_DAYS[range]);

  const typeCounts = split(accounts, USER_TYPES.map((t) => t[1]));
  const byUserType = USER_TYPES.map((t, i) => ({ user_type: t[0], count: typeCounts[i] }));

  // Roles follow the plans people pay for, so they agree with /revenue.
  const planCounts = split(payingAccounts, PLANS.map((p) => p.frac));
  const roleCount = (role) => PLANS.reduce((s, p, i) => s + (p.role === role ? planCounts[i] : 0), 0);
  const byRole = [
    { role_id: 'free', role_name: 'Free', count: accounts - payingAccounts },
    { role_id: 'pro', role_name: 'Pro', count: roleCount('pro') },
    { role_id: 'club', role_name: 'Club', count: roleCount('club') },
  ];

  const paidOnce = now.everSubscribed;
  const startedCheckout = Math.min(accounts, Math.round(paidOnce * 1.25));
  const conversionFunnel = [
    { step: 'Accounts', count: accounts },
    { step: 'Started checkout', count: startedCheckout },
    { step: 'Paid at least once', count: paidOnce },
    { step: 'Active subscription', count: payingAccounts },
  ];

  const data = {
    meta: makeMeta(range, site),
    totals: { accounts, active_sessions: activeSessions, paying_accounts: payingAccounts },
    period: {
      signups: { value: signupsValue, previous: signupsPrev, delta_pct: deltaPct(signupsValue, signupsPrev) },
      active_accounts: { value: activeValue, previous: activePrev, delta_pct: deltaPct(activeValue, activePrev) },
    },
    series: {
      signups: w.buckets.map((b) => ({ date: b.label, count: sum(tl, b.idxs, 'signups') })),
    },
    breakdowns: {
      by_user_type: byUserType,
      by_role: byRole,
      conversion_funnel: conversionFunnel,
      retention: retention(tl),
    },
  };

  if (simulate === 'schema_change') {
    data.totals.users = data.totals.accounts;
    delete data.totals.accounts;
    delete data.breakdowns.by_user_type;
  }

  return data;
}

module.exports = { generate };
