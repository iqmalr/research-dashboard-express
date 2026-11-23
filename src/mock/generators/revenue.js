const { stableRand, deltaPct, split, makeMeta } = require('../helpers');
const { getTimeline, getWindow, sum, dayActivity, DAY, KIND_PRICE, CREDITS_PER_PACK, PLANS } = require('../timeline');

const KINDS = ['credit_pack', 'report', 'report_item'];
const zero = () => ({ value: 0, previous: 0, delta_pct: null });

function emptyResponse(range, site) {
  return {
    meta: makeMeta(range, site),
    totals: { mrr: 0, arr: 0, active_subscriptions: 0, cancel_at_period_end: 0, credits_outstanding: 0, reports_pending: 0, oldest_pending_report_hours: 0 },
    period: { revenue: zero(), subscription_revenue: zero(), order_revenue: zero(), orders: zero(), refunds: zero(), new_subscriptions: zero() },
    series: { revenue: [] },
    breakdowns: { subscriptions_by_status: [], subscribers_by_plan: [], orders_by_kind: [], top_products: [], credits_by_reason: [] },
  };
}

function generate(range, site, simulate) {
  if (simulate === 'empty') return emptyResponse(range, site);

  const tl = getTimeline();
  const w = getWindow(tl, range);
  const now = tl.days[tl.T];
  const pair = (key) => {
    const value = sum(tl, w.cur, key);
    const previous = sum(tl, w.prev, key);
    return { value, previous, delta_pct: deltaPct(value, previous) };
  };

  // Current state
  const activeSubs = now.active; // same number as /users totals.paying_accounts
  const planCounts = split(activeSubs, PLANS.map((p) => p.frac));
  const subscribersByPlan = PLANS.map((p, i) => ({
    plan_id: p.id,
    plan_name: p.name,
    billing_interval: p.interval,
    count: planCounts[i],
    mrr: p.interval === 'year' ? Math.round((planCounts[i] * p.price) / 12) : planCounts[i] * p.price,
  }));
  const mrr = subscribersByPlan.reduce((s, p) => s + p.mrr, 0);

  // Trialing = subscriptions started in the last 14 days
  const last14 = [];
  for (let i = Math.max(0, tl.T - 13); i <= tl.T; i++) last14.push(i);
  const trialing = Math.min(activeSubs, sum(tl, last14, 'newSubs'));
  // Ending soon = the churn that the timeline already holds for the next 30 days
  let endingSoon = 0;
  for (let k = 1; k <= 30; k++) endingSoon += dayActivity(tl.todayMs + k * DAY).churn;
  const cancelAtPeriodEnd = Math.min(activeSubs, endingSoon);

  const reportsPending = Math.floor(stableRand('reportsPending', now.date) * 5);
  const oldestPendingHours = reportsPending > 0 ? 8 + Math.floor(stableRand('pendingAge', now.date) * 46) : 0;

  // Period
  const kindCounts = KINDS.map((k) => sum(tl, w.cur, k));
  const ordersByKind = KINDS.map((k, i) => ({ product_kind: k, count: kindCounts[i], revenue: kindCounts[i] * KIND_PRICE[k] }));

  // Each product is part of its kind, so it can never exceed it.
  const part = (n, share) => (n > 0 ? Math.max(1, Math.floor(n * share)) : 0);
  const topProducts = [
    { product_id: 'credits-100', product_name: '100 credits', count: part(kindCounts[0], 0.6), unit: KIND_PRICE.credit_pack },
    { product_id: 'scout-report', product_name: 'Scout report', count: part(kindCounts[1], 0.65), unit: KIND_PRICE.report },
  ]
    .filter((p) => p.count > 0)
    .map(({ unit, ...p }) => ({ ...p, revenue: p.count * unit }))
    .sort((a, b) => b.revenue - a.revenue);

  const subRev = pair('subRevenue');
  const orderRev = pair('orderRevenue');
  const revenue = {
    value: subRev.value + orderRev.value,
    previous: subRev.previous + orderRev.previous,
  };
  revenue.delta_pct = deltaPct(revenue.value, revenue.previous);

  const data = {
    meta: makeMeta(range, site),
    totals: {
      mrr,
      arr: mrr * 12,
      active_subscriptions: activeSubs,
      cancel_at_period_end: cancelAtPeriodEnd,
      credits_outstanding: now.credits,
      reports_pending: reportsPending,
      oldest_pending_report_hours: oldestPendingHours,
    },
    period: {
      revenue,
      subscription_revenue: subRev,
      order_revenue: orderRev,
      orders: pair('orders'),
      refunds: pair('refunds'),
      new_subscriptions: pair('newSubs'),
    },
    series: {
      revenue: w.buckets.map((b) => {
        const subscriptions = sum(tl, b.idxs, 'subRevenue');
        const orders = sum(tl, b.idxs, 'orderRevenue');
        return { date: b.label, subscriptions, orders, total: subscriptions + orders };
      }),
    },
    breakdowns: {
      subscriptions_by_status: [
        { status: 'active', count: activeSubs - trialing },
        { status: 'trialing', count: trialing },
        { status: 'past_due', count: 2 + Math.floor(stableRand('pastDue', now.date) * 4) },
        { status: 'canceled', count: now.canceled },
      ],
      subscribers_by_plan: subscribersByPlan,
      orders_by_kind: ordersByKind,
      top_products: topProducts,
      credits_by_reason: [
        { reason: 'purchase', credits: kindCounts[0] * CREDITS_PER_PACK },
        { reason: 'usage', credits: -sum(tl, w.cur, 'creditsUsed') },
      ],
    },
  };

  if (simulate === 'schema_change') {
    data.totals.recurring_revenue = data.totals.mrr;
    delete data.totals.mrr;
    delete data.breakdowns.top_products;
  }

  return data;
}

module.exports = { generate };
