const { supabase } = require('../../lib/supabase');
const { getDateRange, deltaPct, makeMeta } = require('../../lib/dateRange');

async function getCms(req, res) {
  const range = req.query.range || '30d';
  const site = req.query.site || 'football-analytics';
  const { curStart, curEnd, prevStart, prevEnd, daysCount } = getDateRange(range);

  try {
    // --- Billing features / product usage ---
    const { data: features } = await supabase
      .from('billing_features')
      .select('key, name, kind, unit, credit_cost');

    // Usage in period (billing_usage)
    const { data: usageCur } = await supabase
      .from('billing_usage')
      .select('feature_key, quantity, credits')
      .gte('created_at', curStart)
      .lte('created_at', curEnd);

    const { data: usagePrev } = await supabase
      .from('billing_usage')
      .select('feature_key, quantity, credits')
      .gte('created_at', prevStart)
      .lte('created_at', prevEnd);

    // Aggregate usage by feature
    const usageMapCur = groupSum(usageCur || [], 'feature_key', 'quantity');
    const usageMapPrev = groupSum(usagePrev || [], 'feature_key', 'quantity');
    const creditMapCur = groupSum(usageCur || [], 'feature_key', 'credits');

    const featureBreakdown = (features || [])
      .map((f) => ({
        feature_key: f.key,
        feature_name: f.name,
        kind: f.kind,
        unit: f.unit,
        quantity_cur: usageMapCur[f.key] || 0,
        quantity_prev: usageMapPrev[f.key] || 0,
        delta_pct: deltaPct(usageMapCur[f.key] || 0, usageMapPrev[f.key] || 0),
        credits_burned: creditMapCur[f.key] || 0,
      }))
      .sort((a, b) => b.quantity_cur - a.quantity_cur);

    // Total credits burned in period
    const totalCreditsCur = (usageCur || []).reduce((s, r) => s + (r.credits || 0), 0);
    const totalCreditsPrev = (usagePrev || []).reduce((s, r) => s + (r.credits || 0), 0);

    // --- Sites ---
    const { data: sites } = await supabase
      .from('cms_sites')
      .select('id, domain, body');

    const { count: activeSiteCount } = await supabase
      .from('cms_sites')
      .select('*', { count: 'exact', head: true });

    // --- Reports generated ---
    const [{ count: reportsCur }, { count: reportsPrev }] = await Promise.all([
      supabase.from('billing_report_artifacts').select('*', { count: 'exact', head: true })
        .gte('generated_at', curStart).lte('generated_at', curEnd),
      supabase.from('billing_report_artifacts').select('*', { count: 'exact', head: true })
        .gte('generated_at', prevStart).lte('generated_at', prevEnd),
    ]);

    // --- Audit log recent actions ---
    const { data: auditRows } = await supabase
      .from('cms_audit_log')
      .select('action, entity, created_at')
      .gte('created_at', curStart)
      .lte('created_at', curEnd)
      .order('created_at', { ascending: false })
      .limit(100);

    const auditActionCounts = groupCount(auditRows || [], 'action');
    const auditEntityCounts = groupCount(auditRows || [], 'entity');

    // --- Plan summary (active users per plan across sites) ---
    const { data: planSummary } = await supabase
      .from('billing_plans')
      .select('id, name, billing_interval, amount, currency, active, role_id');

    const { data: activePlanSubs } = await supabase
      .from('billing_subscriptions')
      .select('plan_id')
      .eq('status', 'active');

    const subCountByPlan = groupCount(activePlanSubs || [], 'plan_id');
    const planRows = (planSummary || [])
      .filter((p) => p.active)
      .map((p) => ({
        plan_id: p.id,
        plan_name: p.name,
        billing_interval: p.billing_interval,
        amount: p.amount,
        currency: p.currency,
        active_subscribers: subCountByPlan[p.id] || 0,
      }))
      .sort((a, b) => b.active_subscribers - a.active_subscribers);

    // --- Series: usage per day ---
    const { data: usageSeriesRows } = await supabase
      .from('billing_usage')
      .select('created_at, quantity')
      .gte('created_at', curStart)
      .lte('created_at', curEnd)
      .order('created_at', { ascending: true });

    const usageSeries = bucketSumByDay(usageSeriesRows || [], 'created_at', 'quantity', curStart, daysCount);

    res.json({
      meta: makeMeta(range, site),
      totals: {
        active_sites: activeSiteCount || 0,
        reports_generated: reportsCur || 0,
        credits_burned: totalCreditsCur,
        active_features: (features || []).filter((f) => (usageMapCur[f.key] || 0) > 0).length,
      },
      period: {
        reports: {
          value: reportsCur || 0,
          previous: reportsPrev || 0,
          delta_pct: deltaPct(reportsCur || 0, reportsPrev || 0),
        },
        credits_burned: {
          value: totalCreditsCur,
          previous: totalCreditsPrev,
          delta_pct: deltaPct(totalCreditsCur, totalCreditsPrev),
        },
      },
      series: { usage: usageSeries },
      breakdowns: {
        features: featureBreakdown,
        plans: planRows,
        audit_actions: Object.entries(auditActionCounts).map(([action, count]) => ({ action, count })),
        audit_entities: Object.entries(auditEntityCounts).map(([entity, count]) => ({ entity, count })),
        sites: (sites || []).map((s) => ({ site_id: s.id, domain: s.domain || s.id })),
      },
    });
  } catch (err) {
    console.error('cms error:', err);
    res.status(500).json({ error: 'Failed to fetch CMS stats', detail: err.message });
  }
}

function groupSum(rows, keyField, valueField) {
  const totals = {};
  for (const row of rows) {
    const k = row[keyField] || 'unknown';
    totals[k] = (totals[k] || 0) + (row[valueField] || 0);
  }
  return totals;
}

function groupCount(rows, field) {
  const counts = {};
  for (const row of rows) {
    const k = row[field] || 'unknown';
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

function bucketSumByDay(rows, timeField, valueField, startIso, daysCount) {
  const totals = {};
  for (const r of rows) {
    const day = r[timeField].slice(0, 10);
    totals[day] = (totals[day] || 0) + (r[valueField] || 0);
  }
  const result = [];
  const start = new Date(startIso);
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(start.getTime() + i * 86400 * 1000);
    const day = d.toISOString().slice(0, 10);
    result.push({ date: day, quantity: totals[day] || 0 });
  }
  return result;
}

module.exports = { getCms };
