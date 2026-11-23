const { supabase } = require('../../lib/supabase');
const { getDateRange, deltaPct, makeMeta } = require('../../lib/dateRange');

async function getRevenue(req, res) {
  const range = req.query.range || '30d';
  const site = req.query.site || 'football-analytics';
  const { curStart, curEnd, prevStart, prevEnd } = getDateRange(range);

  try {
    // --- Active subscriptions + plan breakdown for MRR ---
    const { data: activeSubs } = await supabase
      .from('billing_subscriptions')
      .select('id, plan_id, status, cancel_at_period_end, billing_plans(id, name, billing_interval, amount, currency)')
      .eq('status', 'active');

    // MRR: monthly normalise — annual plans divided by 12
    let mrr = 0;
    const planMap = {};
    for (const sub of activeSubs || []) {
      const plan = sub.billing_plans;
      if (!plan) continue;
      const monthlyAmount = plan.billing_interval === 'year'
        ? Math.round(plan.amount / 12)
        : plan.amount;
      mrr += monthlyAmount;
      if (!planMap[plan.id]) {
        planMap[plan.id] = { plan_id: plan.id, plan_name: plan.name, billing_interval: plan.billing_interval, count: 0, mrr: 0 };
      }
      planMap[plan.id].count++;
      planMap[plan.id].mrr += monthlyAmount;
    }

    const subscribersByPlan = Object.values(planMap).sort((a, b) => b.mrr - a.mrr);
    const cancelAtPeriodEnd = (activeSubs || []).filter((s) => s.cancel_at_period_end).length;

    // New subscriptions in period
    const [{ count: newSubsCur }, { count: newSubsPrev }] = await Promise.all([
      supabase.from('billing_subscriptions').select('*', { count: 'exact', head: true })
        .gte('created_at', curStart).lte('created_at', curEnd),
      supabase.from('billing_subscriptions').select('*', { count: 'exact', head: true })
        .gte('created_at', prevStart).lte('created_at', prevEnd),
    ]);

    // --- Invoices (subscription revenue) ---
    const [{ data: invoicesCur }, { data: invoicesPrev }] = await Promise.all([
      supabase.from('billing_invoices').select('amount_paid, currency')
        .gte('paid_at', curStart).lte('paid_at', curEnd),
      supabase.from('billing_invoices').select('amount_paid, currency')
        .gte('paid_at', prevStart).lte('paid_at', prevEnd),
    ]);

    const subRevCur = sumField(invoicesCur || [], 'amount_paid');
    const subRevPrev = sumField(invoicesPrev || [], 'amount_paid');

    // --- Orders (one-off revenue) ---
    const [{ data: ordersCur }, { data: ordersPrev }] = await Promise.all([
      supabase.from('billing_orders').select('amount_paid, currency, product_kind, status')
        .gte('paid_at', curStart).lte('paid_at', curEnd).eq('status', 'paid'),
      supabase.from('billing_orders').select('amount_paid, currency, product_kind, status')
        .gte('paid_at', prevStart).lte('paid_at', prevEnd).eq('status', 'paid'),
    ]);

    const orderRevCur = sumField(ordersCur || [], 'amount_paid');
    const orderRevPrev = sumField(ordersPrev || [], 'amount_paid');

    const totalRevCur = subRevCur + orderRevCur;
    const totalRevPrev = subRevPrev + orderRevPrev;

    // --- Orders by kind ---
    const orderKindMap = {};
    for (const o of ordersCur || []) {
      const k = o.product_kind || 'unknown';
      if (!orderKindMap[k]) orderKindMap[k] = { product_kind: k, count: 0, revenue: 0 };
      orderKindMap[k].count++;
      orderKindMap[k].revenue += o.amount_paid || 0;
    }
    const ordersByKind = Object.values(orderKindMap).sort((a, b) => b.revenue - a.revenue);

    // --- Top products ---
    const { data: topProductRows } = await supabase
      .from('billing_orders')
      .select('product_id, product_name, amount_paid')
      .gte('paid_at', curStart)
      .lte('paid_at', curEnd)
      .eq('status', 'paid');

    const productMap = {};
    for (const o of topProductRows || []) {
      const k = o.product_id;
      if (!productMap[k]) productMap[k] = { product_id: k, product_name: o.product_name, count: 0, revenue: 0 };
      productMap[k].count++;
      productMap[k].revenue += o.amount_paid || 0;
    }
    const topProducts = Object.values(productMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

    // --- Subscriptions by status ---
    const { data: allSubStatuses } = await supabase
      .from('billing_subscriptions')
      .select('status');

    const statusMap = groupCount(allSubStatuses || [], 'status');
    const subscriptionsByStatus = Object.entries(statusMap).map(([status, count]) => ({ status, count }));

    // --- Revenue series (daily invoices) ---
    const { data: revSeriesRows } = await supabase
      .from('billing_invoices')
      .select('paid_at, amount_paid')
      .gte('paid_at', curStart)
      .lte('paid_at', curEnd)
      .order('paid_at', { ascending: true });

    const { daysCount } = getDateRange(range);
    const revSeries = bucketRevByDay(revSeriesRows || [], curStart, daysCount);

    // Pending reports / credits from billing_usage
    const { count: reportsPending } = await supabase
      .from('billing_report_artifacts')
      .select('*', { count: 'exact', head: true })
      .gt('expires_at', new Date().toISOString());

    const { data: creditsRows } = await supabase
      .from('billing_credit_ledger')
      .select('delta')
      .gte('created_at', curStart);
    const creditsOutstanding = (creditsRows || []).reduce((s, r) => s + (r.delta || 0), 0);

    res.json({
      meta: makeMeta(range, site),
      totals: {
        mrr,
        arr: mrr * 12,
        active_subscriptions: (activeSubs || []).length,
        cancel_at_period_end: cancelAtPeriodEnd,
        credits_outstanding: Math.max(0, creditsOutstanding),
        reports_pending: reportsPending || 0,
        oldest_pending_report_hours: 0,
      },
      period: {
        revenue: { value: totalRevCur, previous: totalRevPrev, delta_pct: deltaPct(totalRevCur, totalRevPrev) },
        subscription_revenue: { value: subRevCur, previous: subRevPrev, delta_pct: deltaPct(subRevCur, subRevPrev) },
        order_revenue: { value: orderRevCur, previous: orderRevPrev, delta_pct: deltaPct(orderRevCur, orderRevPrev) },
        orders: { value: (ordersCur || []).length, previous: (ordersPrev || []).length, delta_pct: deltaPct((ordersCur || []).length, (ordersPrev || []).length) },
        refunds: { value: 0, previous: 0, delta_pct: null },
        new_subscriptions: { value: newSubsCur || 0, previous: newSubsPrev || 0, delta_pct: deltaPct(newSubsCur || 0, newSubsPrev || 0) },
      },
      series: { revenue: revSeries },
      breakdowns: {
        subscriptions_by_status: subscriptionsByStatus,
        subscribers_by_plan: subscribersByPlan,
        orders_by_kind: ordersByKind,
        top_products: topProducts,
        credits_by_reason: [],
      },
    });
  } catch (err) {
    console.error('revenue error:', err);
    res.status(500).json({ error: 'Failed to fetch revenue stats', detail: err.message });
  }
}

function sumField(rows, field) {
  return rows.reduce((s, r) => s + (r[field] || 0), 0);
}

function groupCount(rows, field) {
  const counts = {};
  for (const row of rows) {
    const k = row[field] || 'unknown';
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

function bucketRevByDay(rows, startIso, daysCount) {
  const totals = {};
  for (const r of rows) {
    const day = r.paid_at.slice(0, 10);
    totals[day] = (totals[day] || 0) + (r.amount_paid || 0);
  }
  const result = [];
  const start = new Date(startIso);
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(start.getTime() + i * 86400 * 1000);
    const day = d.toISOString().slice(0, 10);
    result.push({ date: day, revenue: totals[day] || 0 });
  }
  return result;
}

module.exports = { getRevenue };
