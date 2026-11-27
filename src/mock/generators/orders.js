const { makeMeta, stableRand } = require('../helpers');

const USERS = ['volasonos+club@atomicmail.io', 'mail.yanafriyoko@gmail.com', 'zylewo@mailinator.com', 'volasonos+admin@atomicmail.io', 'volasonos@atomicmail.io', 'xitiwil@mailinator.com'];
const REPORT_USERS = ['volasonos+club@atomicmail.io', 'volasonos+club1@atomicmail.io', 'mail.yanafriyoko+club@gmail.com'];
const label = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const day = (n) => new Date(Date.UTC(2026, 10, 3) - n * 86400000).toISOString().slice(0, 10);
const pick = (arr, k, i) => arr[Math.floor(stableRand(k, i) * arr.length)];

function custom() {
  return Array.from({ length: 30 }, (_, i) => {
    const status = pick(['delivered', 'delivered', 'generation_failed', 'review', 'paid'], 's', i);
    const created = day(Math.floor(i * 1.6));
    const shortlist = i === 9 || i === 10;
    return {
      created, user: pick(USERS, 'u', i), sub: '',
      report: shortlist ? 'Scouting Shortlist' : 'Player Micro-Report',
      status, status_label: label(status),
      price: shortlist ? 10000 : status === 'paid' && i % 2 ? 0 : 49,
      delivered: status === 'delivered' ? created : '',
      created_at: `${created}, 17:00`, paid_at: status === 'review' ? '' : `${created}, 17:00`,
    };
  });
}

function reports() {
  return Array.from({ length: 45 }, (_, i) => {
    const status = i < 4 ? 'delivered' : pick(['pending_payment', 'pending_payment', 'qa_failed', 'delivered'], 's', i);
    const created = day(i * 2 + 4);
    const dillon = i === 6 || i === 7;
    return {
      created, user: dillon ? 'Dillon Hall' : pick(REPORT_USERS, 'u', i), sub: dillon ? 'dillon@footballanalytics.ai' : '',
      type: 'player_scouting', tier: pick(['Lite', 'Full'], 't', i),
      status, status_label: label(status),
      delivered: status === 'delivered' ? created : '',
      name: '-', created_at: `${created}, 17:00`, delivered_at: status === 'delivered' ? `${created}, 17:00` : '-',
    };
  });
}

function generate(range, site) {
  return {
    meta: makeMeta(range, site),
    kpis: [
      { label: 'Custom orders', value: 30, chip: '12', note: 'delivered' },
      { label: 'Report orders', value: 45, chip: '18', note: 'delivered' },
      { label: 'Paid orders', value: 26, note: 'with payment date' },
      { label: 'Paid revenue', value: 2093100, text: 'EUR 20,931', note: 'custom reports only' },
    ],
    custom_orders: custom(),
    report_orders: reports(),
  };
}

module.exports = { generate };
