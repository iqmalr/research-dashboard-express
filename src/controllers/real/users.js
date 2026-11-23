const { supabase } = require('../../lib/supabase');
const { getDateRange, deltaPct, makeMeta } = require('../../lib/dateRange');

async function getUsers(req, res) {
  const range = req.query.range || '30d';
  const site = req.query.site || 'football-analytics';
  const { curStart, curEnd, prevStart, prevEnd, daysCount } = getDateRange(range);

  try {
    // --- Totals ---
    const [
      { count: totalAccounts },
      { count: activeSubscriptions },
      { count: activeSessions },
    ] = await Promise.all([
      supabase.from('site_users').select('*', { count: 'exact', head: true }),
      supabase.from('billing_subscriptions').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('auth_refresh_tokens').select('*', { count: 'exact', head: true })
        .gte('expires_at', new Date().toISOString())
        .is('revoked_at', null),
    ]);

    // --- Period: signups current vs previous ---
    const [{ count: signupsCur }, { count: signupsPrev }] = await Promise.all([
      supabase.from('site_users').select('*', { count: 'exact', head: true })
        .gte('created_at', curStart).lte('created_at', curEnd),
      supabase.from('site_users').select('*', { count: 'exact', head: true })
        .gte('created_at', prevStart).lte('created_at', prevEnd),
    ]);

    // --- Series: signups per bucket (daily for 7d/30d, weekly for 90d, monthly for 12m) ---
    const { data: signupRows } = await supabase
      .from('site_users')
      .select('created_at')
      .gte('created_at', curStart)
      .lte('created_at', curEnd)
      .order('created_at', { ascending: true });

    const signupSeries = bucketByDay(signupRows || [], 'created_at', curStart, daysCount);

    // --- Breakdowns: by user_type ---
    const { data: byUserType } = await supabase
      .from('site_users')
      .select('user_type')
      .not('user_type', 'is', null);

    const userTypeCounts = groupCount(byUserType || [], 'user_type');
    const totalForPct = totalAccounts || 1;
    const byUserTypeResult = Object.entries(userTypeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([user_type, count]) => ({
        user_type,
        count,
        pct: Math.round((count / totalForPct) * 1000) / 10,
      }));

    // --- Breakdowns: by role (from billing_subscriptions joined with billing_plans) ---
    const { data: subRows } = await supabase
      .from('billing_subscriptions')
      .select('plan_id, billing_plans(name)')
      .eq('status', 'active');

    const roleCounts = groupCount(subRows || [], 'plan_id');
    const byRole = Object.entries(roleCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([plan_id, count]) => {
        const row = (subRows || []).find((r) => r.plan_id === plan_id);
        return {
          role_id: plan_id,
          role_name: row?.billing_plans?.name || plan_id,
          count,
        };
      });
    // Add free tier (users without active sub)
    const freeCount = (totalAccounts || 0) - (activeSubscriptions || 0);
    if (freeCount > 0) byRole.unshift({ role_id: 'free', role_name: 'Free', count: freeCount });

    // --- Conversion funnel ---
    const { count: startedCheckout } = await supabase
      .from('billing_orders')
      .select('*', { count: 'exact', head: true });

    const { count: paidOnce } = await supabase
      .from('billing_orders')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'paid');

    const conversionFunnel = [
      { step: 'Accounts',           count: totalAccounts || 0 },
      { step: 'Started checkout',   count: startedCheckout || 0 },
      { step: 'Paid at least once', count: paidOnce || 0 },
      { step: 'Active subscription', count: activeSubscriptions || 0 },
    ];

    // --- Retention cohorts (last 4 complete months) ---
    const retention = await buildRetentionCohorts();

    res.json({
      meta: makeMeta(range, site),
      totals: {
        accounts: totalAccounts || 0,
        active_sessions: activeSessions || 0,
        paying_accounts: activeSubscriptions || 0,
      },
      period: {
        signups: { value: signupsCur || 0, previous: signupsPrev || 0, delta_pct: deltaPct(signupsCur || 0, signupsPrev || 0) },
        active_accounts: { value: activeSessions || 0, previous: 0, delta_pct: null },
      },
      series: {
        signups: signupSeries,
      },
      breakdowns: {
        by_user_type: byUserTypeResult,
        by_role: byRole,
        conversion_funnel: conversionFunnel,
        retention,
      },
    });
  } catch (err) {
    console.error('users error:', err);
    res.status(500).json({ error: 'Failed to fetch user stats', detail: err.message });
  }
}

// --- Retention: for each of the last 4 complete months, count signups in that month
// then count how many of those users were active (had a subscription) 1/2/3 months later.
// Supabase doesn't do complex SQL easily over JS client, so we approximate with created_at counts.
async function buildRetentionCohorts() {
  const now = new Date();
  const cohorts = [];

  for (let monthsAgo = 4; monthsAgo >= 1; monthsAgo--) {
    const cohortDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1));
    const cohortEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo + 1, 1));
    const cohortStr = cohortDate.toISOString().slice(0, 7);

    const { data: cohortUsers } = await supabase
      .from('site_users')
      .select('id, created_at')
      .gte('created_at', cohortDate.toISOString())
      .lt('created_at', cohortEnd.toISOString());

    const signups = (cohortUsers || []).length;
    if (signups === 0) {
      cohorts.push({ cohort: cohortStr, signups: 0, m1_pct: null, m2_pct: null, m3_pct: null });
      continue;
    }

    const userIds = (cohortUsers || []).map((u) => u.id);

    // m1: users with subscription created_at >= cohortEnd (i.e. they subscribed after joining)
    const m1End = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo + 2, 1));
    const { count: m1Active } = await supabase
      .from('billing_subscriptions')
      .select('*', { count: 'exact', head: true })
      .in('user_id', userIds)
      .gte('created_at', cohortDate.toISOString())
      .lt('created_at', m1End.toISOString());

    const m2End = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo + 3, 1));
    const m2_pct = monthsAgo >= 2 ? await retentionPct(userIds, cohortDate, m2End) : null;
    const m3End = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo + 4, 1));
    const m3_pct = monthsAgo >= 3 ? await retentionPct(userIds, cohortDate, m3End) : null;

    cohorts.push({
      cohort: cohortStr,
      signups,
      m1_pct: signups > 0 ? Math.round(((m1Active || 0) / signups) * 1000) / 10 : null,
      m2_pct,
      m3_pct,
    });
  }

  return cohorts;
}

async function retentionPct(userIds, cohortStart, periodEnd) {
  const { count } = await supabase
    .from('billing_subscriptions')
    .select('*', { count: 'exact', head: true })
    .in('user_id', userIds)
    .gte('created_at', cohortStart.toISOString())
    .lt('created_at', periodEnd.toISOString());

  return userIds.length > 0 ? Math.round(((count || 0) / userIds.length) * 1000) / 10 : null;
}

// Bucket rows by calendar day, filling gaps with 0
function bucketByDay(rows, field, startIso, daysCount) {
  const counts = {};
  for (const row of rows) {
    const day = row[field].slice(0, 10);
    counts[day] = (counts[day] || 0) + 1;
  }
  const result = [];
  const start = new Date(startIso);
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(start.getTime() + i * 86400 * 1000);
    const day = d.toISOString().slice(0, 10);
    result.push({ date: day, count: counts[day] || 0 });
  }
  return result;
}

function groupCount(rows, field) {
  const counts = {};
  for (const row of rows) {
    const key = row[field] || 'unknown';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

module.exports = { getUsers };
