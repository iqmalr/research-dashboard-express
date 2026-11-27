const { makeMeta, stableRand } = require('../helpers');

const pick = (arr, key, i) => arr[Math.floor(stableRand(key, i) * arr.length) % arr.length];
const NAMES = ['Arthur Morgan', 'Dillon Hall', 'Eric Brew', 'Ethan Chatti', 'Richard Patinini', 'Cimi Chunkin', 'Amir Cizmic', 'Kevin Mwenda', 'Kristians Vigo Valdavs'];
const DOMAINS = ['atomicmail.io', 'flakeian.com', 'hudzer.com', 'fanzher.com', 'example.com', 'jcaton.com'];
const STEMS = ['volasonos+club', 'volasonos+fan', 'mail.yanafriyoko+fan', 'nexosas', 'hipeme', 'dowic', 'heyaw', 'gafedeh', 'lekekoh', 'masah'];
const AGO = ['today', '1d ago', '7d ago', '13d ago', '24d ago', '1mo ago', '2mo ago', '3mo ago', 'never'];
const MONTH_END = Date.UTC(2026, 10, 18);

function build() {
  return Array.from({ length: 376 }, (_, i) => {
    const google = i >= 280 && i < 376 ? stableRand('g', i) > 0.25 : false;
    const name = google ? pick(NAMES, 'n', i) : '';
    const email = google ? `${name.toLowerCase().replace(/\W+/g, '')}${100 + i}@gmail.com` : `${pick(STEMS, 's', i)}${i % 23}@${pick(DOMAINS, 'd', i)}`;
    const type = stableRand('t', i) < 0.7 ? 'club' : stableRand('t2', i) < 0.8 ? 'fan' : stableRand('t3', i) < 0.7 ? 'player' : 'agent';
    const tier = stableRand('tier', i) < 0.85 ? 'Free' : pick(['Pro', 'Lite', 'Club'], 'tr', i);
    const verified = stableRand('v', i) > 0.06;
    const days = Math.floor(i * 1.1 + stableRand('sd', i) * 3);
    const signed = new Date(MONTH_END - days * 86400000).toISOString().slice(0, 10);
    const orders = stableRand('o', i) > 0.97 ? Math.ceil(stableRand('oc', i) * 27) : 0;
    return {
      user: name || email,
      sub: name ? email : '',
      type,
      tier,
      login: google ? 'Google' : 'Email',
      email_status: verified ? 'verified' : 'not verified',
      signed_up: signed,
      last_active: verified ? pick(AGO, 'la', i) : 'never',
      orders,
      role: '-',
      seats: type === 'club' && tier !== 'Free' ? 3 : 0,
      payment: 'active',
      last_signin: verified ? signed : '-',
      trial_ends: '-',
      custom_orders: orders ? Math.ceil(orders / 2) : 0,
      report_orders: orders ? Math.floor(orders / 2) : 0,
      signed_up_at: `${signed} 14:11`,
    };
  });
}

function generate(range, site) {
  return {
    meta: makeMeta(range, site),
    kpis: [
      { label: 'Registered users', value: 376, chip: '+2', note: 'this month' },
      { label: 'New (30 days)', value: 2, chip: '▼ 87%', note: 'vs prev. 30d' },
      { label: 'Active (7 days)', value: 3, chip: '1%', note: 'of users' },
      { label: 'Active (30 days)', value: 9, chip: '2%', note: 'of users' },
      { label: 'Non-trial tiers', value: 376, note: '361 free, 7 club, 7 pro, 1 lite' },
      { label: 'Email not verified', value: 22, chip: '6%', note: 'of users' },
    ],
    users: build(),
  };
}

module.exports = { generate };
