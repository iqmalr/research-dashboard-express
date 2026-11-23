// Mulberry32 PRNG — fast, good distribution
function makePrng(seed) {
  let s = seed >>> 0;
  return function rand() {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

// Stable random number in [0, 1) for a (metric, key) pair. Same inputs, same
// output, forever. This is what keeps past days from changing.
function stableRand(metric, key, k = 0) {
  return makePrng(hashStr(`${metric}:${key}:${k}`))();
}

function deltaPct(value, previous) {
  if (previous === 0) return null;
  return Math.round(((value - previous) / previous) * 1000) / 10;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// Split `total` by fixed fractions (largest remainder). Sum guaranteed = total.
function split(total, fracs) {
  const fsum = fracs.reduce((a, b) => a + b, 0);
  const exact = fracs.map((f) => (total * f) / fsum);
  const vals = exact.map(Math.floor);
  let rest = total - vals.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; rest > 0; j++, rest--) vals[order[j % order.length][1]]++;
  return vals;
}

function makeMeta(range, site) {
  return {
    generated_at: new Date().toISOString(),
    range,
    site_id: site,
    currency: 'eur',
  };
}

module.exports = { stableRand, deltaPct, round1, split, makeMeta };
