const { makeMeta } = require('../helpers');

// Static fixture shaped like the Football Analytics overview screen.
const MONTHS = [
  ['2025-11', 3, 0, 0], ['2025-12', 5, 0, 0], ['2026-01', 4, 0, 0], ['2026-02', 9, 11.1, 11.1],
  ['2026-03', 5, 20, 20], ['2026-04', 11, 9.1, 9.1], ['2026-05', 5, 20, 20], ['2026-06', 39, 12.8, 5.1],
  ['2026-07', 83, 6, 4.8], ['2026-08', 140, 4.3, 2.9], ['2026-09', 19, 42.1, 42.1], ['2026-10', 14, 28.6, 0],
];

function generate(range, site) {
  return {
    meta: makeMeta(range, site),
    kpis: {
      users: [
        { label: 'Registered users', value: 374, chip: '+0', note: 'this month' },
        { label: 'New (30 days)', value: 1, chip: '▼ 95%', note: 'vs prev. 30d' },
        { label: 'Active (7 days)', value: 4, chip: '1%', note: 'of users' },
        { label: 'Active (30 days)', value: 9, chip: '2%', note: 'of users' },
        { label: 'Non-trial tiers', value: 374, note: '360 free, 7 club, 6 pro, 1 lite' },
        { label: 'Email not verified', value: 21, chip: '6%', note: 'of users' },
      ],
      orders: [
        { label: 'Custom orders', value: 30, chip: '12', note: 'delivered' },
        { label: 'Report orders', value: 45, chip: '18', note: 'delivered' },
        { label: 'Paid orders', value: 26, note: 'with payment date' },
        { label: 'Paid revenue', value: 2093100, text: 'EUR 20,931', note: 'custom reports only' },
      ],
    },
    activation_funnel: [
      { step: 'Registered', count: 374 },
      { step: 'Signed in', count: 350 },
      { step: 'Active 30d', count: 9 },
      { step: 'Active 7d', count: 4 },
    ],
    signups_per_month: MONTHS.map(([month, count]) => ({ month, count })),
    by_user_type: [
      { user_type: 'Club', count: 358 }, { user_type: 'Fan', count: 13 },
      { user_type: 'Player', count: 2 }, { user_type: 'Agent', count: 1 },
    ],
    by_login_method: [{ method: 'Google', count: 282 }, { method: 'Email', count: 92 }],
    subscription_status: [
      { status: 'Non-trial', count: 374 }, { status: 'Trial running', count: 0 }, { status: 'Trial expired', count: 0 },
    ],
    trials_ending: [
      { email: 'trial.one@example.com', days_left: 2 },
      { email: 'trial.two@example.com', days_left: 5 },
    ],
    active_clubs: [
      { email: 'volasonos+club@atomicmail.io', seats: 3 },
      { email: 'volasonos+admin@atomicmail.io', seats: 1 },
      { email: 'admin.footballanalytics.ai@yopmail.com', seats: 1 },
      { email: 'volasonos+club1@atomicmail.io', seats: 1 },
      { email: 'volasonos+newclub@atomicmail.io', seats: 1 },
    ],
    unpaid_orders: [
      { email: 'a@b.com', product: 'Player Micro-Report · 3 Sept 2026', amount: 1500 },
      { email: 'a@b.com', product: 'Player Micro-Report · 3 Sept 2026', amount: 1500 },
      { email: 'a@b.com', product: 'Player Micro-Report · 3 Sept 2026', amount: 1500 },
      { email: 'a@b.com', product: 'Player Micro-Report · 3 Sept 2026', amount: 1500 },
      { email: 'meaningdex@gmail.com', product: 'Player Micro-Report · 24 Jul 2026', amount: 1500 },
      { email: 'volasonos+club@atomicmail.io', product: 'player_scouting · 2 Oct 2026', amount: 9500 },
    ],
    retention: MONTHS.slice().reverse().map(([cohort, signups, d1, d7]) => ({
      cohort, signups, day1_pct: d1, day7_pct: d7,
    })),
  };
}

module.exports = { generate };
