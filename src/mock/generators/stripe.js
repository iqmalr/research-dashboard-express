// Mock Stripe API data generator.
// Response shapes match the Stripe API reference (2024-06-20).
// Amounts are in the smallest currency unit (EUR cents).
// Timestamps are Unix seconds (not milliseconds).

const { stableRand } = require('../helpers');
const { getTimeline, iso, DAY, EPOCH, KIND_PRICE, PLANS } = require('../timeline');

const toUnix = (ms) => Math.floor(ms / 1000);

// ── ID helpers ──────────────────────────────────────────────────────────────

function fnv32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

// Deterministic Stripe-style ID: prefix + 24 alphanumeric chars
function sid(prefix, ...seeds) {
  const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let v = fnv32(seeds.join(':'));
  let out = '';
  for (let i = 0; i < 24; i++) {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    out += CHARS[v % 62];
  }
  return `${prefix}_${out}`;
}

// ── Fake person / card data ──────────────────────────────────────────────────

const CARD_BRANDS = ['visa', 'visa', 'visa', 'mastercard', 'mastercard', 'amex'];
const CARD_LAST4S = ['4242', '5555', '0005', '1234', '7890', '4444', '3220', '6011'];
const CARD_COUNTRIES = ['US', 'GB', 'DE', 'FR', 'NL', 'AU', 'SE', 'CA', 'ES', 'IT'];
const FIRST_NAMES = ['Alice', 'Bob', 'Charlie', 'Diana', 'Ethan', 'Fiona', 'George', 'Hannah', 'Ivan', 'Julia', 'Kevin', 'Laura', 'Marco', 'Nina', 'Oscar', 'Priya', 'Quinn', 'Rachel', 'Stefan', 'Talia'];
const LAST_NAMES = ['Smith', 'Jones', 'Johnson', 'Williams', 'Brown', 'Davis', 'Miller', 'Wilson', 'Moore', 'Taylor', 'Anderson', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Garcia', 'Martinez', 'Robinson', 'Clark'];
const DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'example.com', 'proton.me', 'icloud.com'];

function pick(arr, seed, key) {
  return arr[Math.floor(stableRand(key, seed) * arr.length)];
}

function cardDetails(seed) {
  return {
    brand: pick(CARD_BRANDS, seed, 'card_brand'),
    last4: pick(CARD_LAST4S, seed, 'card_last4'),
    country: pick(CARD_COUNTRIES, seed, 'card_country'),
    exp_month: 1 + Math.floor(stableRand('card_exp_m', seed) * 12),
    exp_year: 2026 + Math.floor(stableRand('card_exp_y', seed) * 4),
  };
}

function customerDetails(custId) {
  const first = pick(FIRST_NAMES, custId, 'cust_first');
  const last = pick(LAST_NAMES, custId, 'cust_last');
  const domain = pick(DOMAINS, custId, 'cust_domain');
  return {
    name: `${first} ${last}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}@${domain}`,
  };
}

// ── Pagination helper ────────────────────────────────────────────────────────

// Items are assumed pre-sorted descending by `created`.
function paginate(items, limit, startingAfter, endingBefore) {
  let start = 0;

  if (endingBefore) {
    const idx = items.findIndex((x) => x.id === endingBefore);
    if (idx > 0) {
      const slice = items.slice(Math.max(0, idx - limit), idx);
      return { data: slice, has_more: idx - limit > 0 };
    }
    return { data: [], has_more: false };
  }

  if (startingAfter) {
    const idx = items.findIndex((x) => x.id === startingAfter);
    if (idx !== -1) start = idx + 1;
  }

  const slice = items.slice(start, start + limit);
  return { data: slice, has_more: start + limit < items.length };
}

function makeList(url, { data, has_more }) {
  return { object: 'list', data, has_more, url };
}

// Parse `created[gte]` / `created[lte]` Stripe-style query params (Unix seconds)
function parseCreated(query) {
  return {
    gte: query['created[gte]'] ? parseInt(query['created[gte]'], 10) : null,
    lte: query['created[lte]'] ? parseInt(query['created[lte]'], 10) : null,
  };
}

// ── Stripe fee calculation (2.9% + €0.30 for EU cards) ──────────────────────

function stripeFee(amount) {
  return Math.round(amount * 0.029) + 30;
}

// ── Charge / BalanceTransaction builders ────────────────────────────────────

const PRODUCT_DESC = {
  credit_pack: '100 credits pack',
  report: 'Scout report',
  report_item: 'Report add-on',
};

function buildCharge({ seed, dayUnix, amount, kind, custId }) {
  const chargeId = sid('ch', seed);
  const pmId = sid('pm', seed);
  const piId = sid('pi', seed);
  const txnId = sid('txn', seed);
  const iId = null; // one-time purchases don't have an invoice

  const timeOffset = Math.floor(stableRand('time_off', seed) * 86400);
  const created = dayUnix + timeOffset;
  const c = cardDetails(seed);
  const cust = customerDetails(custId);
  const fee = stripeFee(amount);

  return {
    // BalanceTransaction fields (attached for internal use by btx builder)
    _txnId: txnId,
    _fee: fee,
    _net: amount - fee,
    _kind: kind,
    _custId: custId,
    // Charge object
    id: chargeId,
    object: 'charge',
    amount,
    amount_captured: amount,
    amount_refunded: 0,
    application: null,
    application_fee: null,
    application_fee_amount: null,
    balance_transaction: txnId,
    billing_details: {
      address: { city: null, country: c.country, line1: null, line2: null, postal_code: null, state: null },
      email: cust.email,
      name: cust.name,
      phone: null,
    },
    calculated_statement_descriptor: 'NDL RESEARCH',
    captured: true,
    created,
    currency: 'eur',
    customer: custId,
    description: PRODUCT_DESC[kind] || kind,
    disputed: false,
    failure_balance_transaction: null,
    failure_code: null,
    failure_message: null,
    fraud_details: {},
    invoice: iId,
    livemode: false,
    metadata: {},
    on_behalf_of: null,
    outcome: {
      network_status: 'approved_by_network',
      reason: null,
      risk_level: 'normal',
      risk_score: Math.floor(stableRand('risk', seed) * 25),
      seller_message: 'Payment complete.',
      type: 'authorized',
    },
    paid: true,
    payment_intent: piId,
    payment_method: pmId,
    payment_method_details: {
      card: {
        brand: c.brand,
        checks: { address_line1_check: null, address_postal_code_check: null, cvc_check: 'pass' },
        country: c.country,
        exp_month: c.exp_month,
        exp_year: c.exp_year,
        fingerprint: sid('fp', seed).slice(3, 19),
        funding: 'credit',
        installments: null,
        last4: c.last4,
        mandate: null,
        moto: null,
        network: c.brand,
        three_d_secure: null,
        wallet: null,
      },
      type: 'card',
    },
    radar_options: {},
    receipt_email: cust.email,
    receipt_number: null,
    receipt_url: `https://pay.stripe.com/receipts/acct_mock/${chargeId}`,
    refunded: false,
    review: null,
    shipping: null,
    source_transfer: null,
    statement_descriptor: null,
    statement_descriptor_suffix: null,
    status: 'succeeded',
    transfer_data: null,
    transfer_group: null,
  };
}

function buildBalanceTxnFromCharge(charge) {
  const created = charge.created;
  const availableOn = created + 2 * 86400; // T+2 days
  return {
    id: charge._txnId,
    object: 'balance_transaction',
    amount: charge.amount,
    available_on: availableOn,
    created,
    currency: 'eur',
    description: charge.description,
    exchange_rate: null,
    fee: charge._fee,
    fee_details: [
      {
        amount: charge._fee,
        application: null,
        currency: 'eur',
        description: 'Stripe processing fees',
        type: 'stripe_fee',
      },
    ],
    net: charge._net,
    reporting_category: 'charge',
    source: charge.id,
    status: availableOn < toUnix(Date.now()) ? 'available' : 'pending',
    type: 'charge',
  };
}

// Subscription payment balance_transaction (issued from invoice)
function buildSubPaymentBtx({ seed, created, amount }) {
  const fee = stripeFee(amount);
  const availableOn = created + 2 * 86400;
  const txnId = sid('txn', 'sub', seed);
  const inId = sid('in', 'sub', seed);
  return {
    id: txnId,
    object: 'balance_transaction',
    amount,
    available_on: availableOn,
    created,
    currency: 'eur',
    description: 'Subscription payment',
    exchange_rate: null,
    fee,
    fee_details: [
      { amount: fee, application: null, currency: 'eur', description: 'Stripe processing fees', type: 'stripe_fee' },
    ],
    net: amount - fee,
    reporting_category: 'charge',
    source: inId,
    status: availableOn < toUnix(Date.now()) ? 'available' : 'pending',
    type: 'payment',
  };
}

// ── Build all order charges from timeline (lazy, filters by date) ────────────

function buildChargesForRange(gteUnix, lteUnix) {
  const tl = getTimeline();
  const charges = [];

  for (let i = 0; i <= tl.T; i++) {
    const dayMs = EPOCH + i * DAY;
    const dayUnix = toUnix(dayMs);

    // Quick range pre-check; individual charges can still be outside due to timeOffset
    if (gteUnix !== null && dayUnix + 86400 < gteUnix) continue;
    if (lteUnix !== null && dayUnix > lteUnix) continue;

    const day = tl.days[i];
    const products = [
      { kind: 'credit_pack', count: day.credit_pack },
      { kind: 'report', count: day.report },
      { kind: 'report_item', count: day.report_item },
    ];

    for (const { kind, count } of products) {
      for (let j = 0; j < count; j++) {
        const seed = `${day.date}:${kind}:${j}`;
        const custId = sid('cus', seed);
        const ch = buildCharge({ seed, dayUnix, amount: KIND_PRICE[kind], kind, custId });
        if (gteUnix !== null && ch.created < gteUnix) continue;
        if (lteUnix !== null && ch.created > lteUnix) continue;
        charges.push(ch);
      }
    }
  }

  // Most-recent first (Stripe default)
  charges.sort((a, b) => b.created - a.created);
  return charges;
}

// ── Public generators ────────────────────────────────────────────────────────

function generateBalance() {
  const tl = getTimeline();
  const now = tl.days[tl.T];

  // Approximate available balance: MRR * 0.4 (rough float left after payouts)
  const mrr = PLANS.reduce((s, p) => {
    const frac = p.frac;
    const count = Math.round(now.active * frac);
    return s + (p.interval === 'year' ? Math.round((count * p.price) / 12) : count * p.price);
  }, 0);
  const available = Math.round(mrr * 0.4);
  const pending = Math.round(mrr * 0.1);

  return {
    object: 'balance',
    available: [
      {
        amount: available,
        currency: 'eur',
        source_types: { card: available },
      },
    ],
    connect_reserved: [],
    instant_available: [
      {
        amount: Math.round(available * 0.3),
        currency: 'eur',
        net_available: [
          { amount: Math.round(available * 0.3), destination: 'bank_account', source_types: { card: Math.round(available * 0.3) } },
        ],
        source_types: { card: Math.round(available * 0.3) },
      },
    ],
    issuing: { available: [] },
    livemode: false,
    pending: [
      {
        amount: pending,
        currency: 'eur',
        source_types: { card: pending },
      },
    ],
  };
}

function generateBalanceTransactions(query) {
  const { gte, lte } = parseCreated(query);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const startingAfter = query.starting_after || null;
  const endingBefore = query.ending_before || null;
  const typeFilter = query.type || null;

  const tl = getTimeline();
  const allTxns = [];

  // Order-based charges
  if (!typeFilter || typeFilter === 'charge') {
    const charges = buildChargesForRange(gte, lte);
    for (const ch of charges) {
      allTxns.push(buildBalanceTxnFromCharge(ch));
    }
  }

  // Subscription payments — one per active-subscriber per day (simplified)
  if (!typeFilter || typeFilter === 'payment') {
    for (let i = 0; i <= tl.T; i++) {
      const dayMs = EPOCH + i * DAY;
      const dayUnix = toUnix(dayMs);
      if (gte !== null && dayUnix + 86400 < gte) continue;
      if (lte !== null && dayUnix > lte) continue;

      const day = tl.days[i];
      if (day.newSubs === 0) continue;

      for (let j = 0; j < day.newSubs; j++) {
        const seed = `${day.date}:sub:${j}`;
        const timeOff = Math.floor(stableRand('sub_time', seed) * 86400);
        const created = dayUnix + timeOff;
        if (gte !== null && created < gte) continue;
        if (lte !== null && created > lte) continue;

        const planIdx = Math.floor(stableRand('sub_plan', seed) * PLANS.length);
        const plan = PLANS[planIdx];
        allTxns.push(buildSubPaymentBtx({ seed, created, amount: plan.price }));
      }
    }
  }

  // Refunds
  if (!typeFilter || typeFilter === 'refund') {
    for (let i = 0; i <= tl.T; i++) {
      const dayMs = EPOCH + i * DAY;
      const dayUnix = toUnix(dayMs);
      if (gte !== null && dayUnix + 86400 < gte) continue;
      if (lte !== null && dayUnix > lte) continue;

      const day = tl.days[i];
      if (day.refunds === 0) continue;

      for (let j = 0; j < day.refunds; j++) {
        const seed = `${day.date}:refund:${j}`;
        const timeOff = Math.floor(stableRand('ref_time', seed) * 86400);
        const created = dayUnix + timeOff;
        if (gte !== null && created < gte) continue;
        if (lte !== null && created > lte) continue;

        const amount = -(KIND_PRICE.credit_pack); // refund amount is negative in Stripe
        const fee = stripeFee(KIND_PRICE.credit_pack);
        const txnId = sid('txn', 'ref', seed);
        const refId = sid('re', seed);
        allTxns.push({
          id: txnId,
          object: 'balance_transaction',
          amount,
          available_on: created + 2 * 86400,
          created,
          currency: 'eur',
          description: 'Refund for order',
          exchange_rate: null,
          fee: 0,
          fee_details: [],
          net: amount,
          reporting_category: 'refund',
          source: refId,
          status: 'available',
          type: 'refund',
        });
      }
    }
  }

  allTxns.sort((a, b) => b.created - a.created);
  const page = paginate(allTxns, limit, startingAfter, endingBefore);
  return makeList('/v1/balance_transactions', page);
}

function generateCharges(query) {
  const { gte, lte } = parseCreated(query);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const startingAfter = query.starting_after || null;
  const endingBefore = query.ending_before || null;
  const customerFilter = query.customer || null;

  let charges = buildChargesForRange(gte, lte);
  if (customerFilter) charges = charges.filter((c) => c.customer === customerFilter);

  // Strip internal fields before returning
  const clean = charges.map(({ _txnId, _fee, _net, _kind, _custId, ...c }) => c);
  const page = paginate(clean, limit, startingAfter, endingBefore);
  return makeList('/v1/charges', page);
}

function generateChargeById(chargeId) {
  const tl = getTimeline();
  for (let i = tl.T; i >= 0; i--) {
    const day = tl.days[i];
    const dayMs = EPOCH + i * DAY;
    const dayUnix = toUnix(dayMs);
    for (const kind of ['credit_pack', 'report', 'report_item']) {
      const count = day[kind];
      for (let j = 0; j < count; j++) {
        const seed = `${day.date}:${kind}:${j}`;
        if (sid('ch', seed) === chargeId) {
          const custId = sid('cus', seed);
          const { _txnId, _fee, _net, _kind, _custId, ...ch } = buildCharge({
            seed, dayUnix, amount: KIND_PRICE[kind], kind, custId,
          });
          return ch;
        }
      }
    }
  }
  return null;
}

function generateCustomers(query) {
  const { gte, lte } = parseCreated(query);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const startingAfter = query.starting_after || null;
  const endingBefore = query.ending_before || null;

  const tl = getTimeline();
  const allCustomers = [];

  // One customer per signup day, N signups per day
  for (let i = 0; i <= tl.T; i++) {
    const dayMs = EPOCH + i * DAY;
    const dayUnix = toUnix(dayMs);
    if (gte !== null && dayUnix + 86400 < gte) continue;
    if (lte !== null && dayUnix > lte) continue;

    const day = tl.days[i];
    for (let j = 0; j < day.signups; j++) {
      const seed = `cus:${day.date}:${j}`;
      const timeOff = Math.floor(stableRand('cus_time', seed) * 86400);
      const created = dayUnix + timeOff;
      if (gte !== null && created < gte) continue;
      if (lte !== null && created > lte) continue;

      const custId = sid('cus', seed);
      const details = customerDetails(custId);
      const pmId = sid('pm', seed);

      allCustomers.push({
        id: custId,
        object: 'customer',
        address: null,
        balance: 0,
        created,
        currency: 'eur',
        default_source: null,
        delinquent: stableRand('delinquent', seed) < 0.02,
        description: null,
        discount: null,
        email: details.email,
        invoice_prefix: custId.slice(4, 12).toUpperCase(),
        invoice_settings: {
          custom_fields: null,
          default_payment_method: pmId,
          footer: null,
          rendering_options: null,
        },
        livemode: false,
        metadata: {},
        name: details.name,
        next_invoice_sequence: 1 + Math.floor(stableRand('inv_seq', seed) * 24),
        phone: null,
        preferred_locales: [],
        shipping: null,
        tax_exempt: 'none',
        test_clock: null,
      });
    }
  }

  allCustomers.sort((a, b) => b.created - a.created);
  const page = paginate(allCustomers, limit, startingAfter, endingBefore);
  return makeList('/v1/customers', page);
}

function generateCustomerById(custId) {
  const details = customerDetails(custId);
  const pmId = sid('pm', custId);
  return {
    id: custId,
    object: 'customer',
    address: null,
    balance: 0,
    created: toUnix(EPOCH),
    currency: 'eur',
    default_source: null,
    delinquent: false,
    description: null,
    discount: null,
    email: details.email,
    invoice_prefix: custId.slice(4, 12).toUpperCase(),
    invoice_settings: {
      custom_fields: null,
      default_payment_method: pmId,
      footer: null,
      rendering_options: null,
    },
    livemode: false,
    metadata: {},
    name: details.name,
    next_invoice_sequence: 1,
    phone: null,
    preferred_locales: [],
    shipping: null,
    tax_exempt: 'none',
    test_clock: null,
  };
}

function generateSubscriptions(query) {
  const tl = getTimeline();
  const now = tl.days[tl.T];
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const startingAfter = query.starting_after || null;
  const endingBefore = query.ending_before || null;
  const statusFilter = query.status || 'active';
  const customerFilter = query.customer || null;
  const { gte, lte } = parseCreated(query);

  const allSubs = [];

  // Build active subscriptions from timeline
  for (let i = 0; i <= tl.T; i++) {
    const dayMs = EPOCH + i * DAY;
    const dayUnix = toUnix(dayMs);
    const day = tl.days[i];

    if (day.newSubs === 0) continue;

    for (let j = 0; j < day.newSubs; j++) {
      const seed = `sub:${day.date}:${j}`;
      const timeOff = Math.floor(stableRand('sub_toff', seed) * 86400);
      const created = dayUnix + timeOff;

      if (gte !== null && created < gte) continue;
      if (lte !== null && created > lte) continue;

      const planIdx = Math.floor(stableRand('sub_plan_idx', seed) * PLANS.length);
      const plan = PLANS[planIdx];
      const subId = sid('sub', seed);
      const custId = sid('cus', 'sub_cust', seed);
      const inId = sid('in', seed);
      const priceId = `price_${plan.id}`;
      const prodId = `prod_${plan.role}`;
      const siId = sid('si', seed);

      if (customerFilter && custId !== customerFilter) continue;

      // Determine status
      let status = 'active';
      const isTrialing = created > toUnix(Date.now()) - 14 * 86400;
      const churned = stableRand('churned', seed) < 0.15;
      if (statusFilter === 'all' || statusFilter === status) {
        // keep going
      }

      if (isTrialing) status = 'trialing';
      if (churned && i < tl.T - 30) status = 'canceled';

      if (statusFilter !== 'all' && status !== statusFilter) continue;

      const intervalSeconds = plan.interval === 'year' ? 365 * 86400 : 30 * 86400;
      const cyclesElapsed = Math.floor((toUnix(Date.now()) - created) / intervalSeconds);
      const periodStart = created + cyclesElapsed * intervalSeconds;
      const periodEnd = periodStart + intervalSeconds;

      const details = customerDetails(custId);
      const pmId = sid('pm', 'sub', seed);

      allSubs.push({
        id: subId,
        object: 'subscription',
        application: null,
        application_fee_percent: null,
        automatic_tax: { enabled: false, liability: null },
        billing_cycle_anchor: created,
        billing_thresholds: null,
        cancel_at: null,
        cancel_at_period_end: false,
        canceled_at: status === 'canceled' ? periodEnd : null,
        cancellation_details: { comment: null, feedback: null, reason: null },
        collection_method: 'charge_automatically',
        created,
        currency: 'eur',
        current_period_end: periodEnd,
        current_period_start: periodStart,
        customer: custId,
        days_until_due: null,
        default_payment_method: pmId,
        default_source: null,
        default_tax_rates: [],
        description: null,
        discount: null,
        ended_at: status === 'canceled' ? periodEnd : null,
        invoice_settings: { account_tax_ids: null, issuer: { type: 'self' } },
        items: {
          object: 'list',
          data: [
            {
              id: siId,
              object: 'subscription_item',
              billing_thresholds: null,
              created,
              metadata: {},
              price: {
                id: priceId,
                object: 'price',
                active: true,
                billing_scheme: 'per_unit',
                created: toUnix(EPOCH),
                currency: 'eur',
                custom_unit_amount: null,
                livemode: false,
                lookup_key: null,
                metadata: {},
                nickname: plan.name,
                product: prodId,
                recurring: {
                  aggregate_usage: null,
                  interval: plan.interval,
                  interval_count: 1,
                  trial_period_days: null,
                  usage_type: 'licensed',
                },
                tax_behavior: 'unspecified',
                tiers_mode: null,
                transform_quantity: null,
                type: 'recurring',
                unit_amount: plan.price,
                unit_amount_decimal: String(plan.price),
              },
              quantity: 1,
              subscription: subId,
              tax_rates: [],
            },
          ],
          has_more: false,
          total_count: 1,
          url: `/v1/subscription_items?subscription=${subId}`,
        },
        latest_invoice: inId,
        livemode: false,
        metadata: {},
        next_pending_invoice_item_invoice: null,
        on_behalf_of: null,
        pause_collection: null,
        payment_settings: {
          payment_method_options: null,
          payment_method_types: null,
          save_default_payment_method: 'off',
        },
        pending_invoice_item_interval: null,
        pending_setup_intent: null,
        pending_update: null,
        plan: {
          id: priceId,
          object: 'plan',
          active: true,
          aggregate_usage: null,
          amount: plan.price,
          amount_decimal: String(plan.price),
          billing_scheme: 'per_unit',
          created: toUnix(EPOCH),
          currency: 'eur',
          interval: plan.interval,
          interval_count: 1,
          livemode: false,
          metadata: {},
          meter: null,
          nickname: plan.name,
          product: prodId,
          tiers_mode: null,
          transform_usage: null,
          trial_period_days: null,
          usage_type: 'licensed',
        },
        quantity: 1,
        schedule: null,
        start_date: created,
        status,
        test_clock: null,
        transfer_data: null,
        trial_end: isTrialing ? created + 14 * 86400 : null,
        trial_settings: { end_behavior: { missing_payment_method: 'create_invoice' } },
        trial_start: isTrialing ? created : null,
      });
    }
  }

  allSubs.sort((a, b) => b.created - a.created);
  const page = paginate(allSubs, limit, startingAfter, endingBefore);
  return makeList('/v1/subscriptions', page);
}

function generateInvoices(query) {
  const { gte, lte } = parseCreated(query);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const startingAfter = query.starting_after || null;
  const endingBefore = query.ending_before || null;
  const statusFilter = query.status || null;
  const customerFilter = query.customer || null;

  const tl = getTimeline();
  const allInvoices = [];

  for (let i = 0; i <= tl.T; i++) {
    const dayMs = EPOCH + i * DAY;
    const dayUnix = toUnix(dayMs);
    const day = tl.days[i];

    if (day.newSubs === 0) continue;

    for (let j = 0; j < day.newSubs; j++) {
      const seed = `sub:${day.date}:${j}`;
      const timeOff = Math.floor(stableRand('inv_toff', seed) * 86400);
      const created = dayUnix + timeOff;

      if (gte !== null && created < gte) continue;
      if (lte !== null && created > lte) continue;

      const planIdx = Math.floor(stableRand('sub_plan_idx', seed) * PLANS.length);
      const plan = PLANS[planIdx];
      const custId = sid('cus', 'sub_cust', seed);
      const inId = sid('in', seed);
      const subId = sid('sub', seed);
      const priceId = `price_${plan.id}`;
      const prodId = `prod_${plan.role}`;
      const piId = sid('pi', 'inv', seed);
      const chId = sid('ch', 'inv', seed);
      const liId = sid('li', seed);

      if (customerFilter && custId !== customerFilter) continue;

      const status = 'paid';
      if (statusFilter && status !== statusFilter) continue;

      const details = customerDetails(custId);
      const paidAt = created + Math.floor(stableRand('paid_offset', seed) * 300);
      const intervalSeconds = plan.interval === 'year' ? 365 * 86400 : 30 * 86400;
      const periodStart = created;
      const periodEnd = created + intervalSeconds;

      allInvoices.push({
        id: inId,
        object: 'invoice',
        account_country: 'NL',
        account_name: 'NDL Research',
        account_tax_ids: null,
        amount_due: plan.price,
        amount_paid: plan.price,
        amount_remaining: 0,
        amount_shipping: 0,
        application: null,
        application_fee_amount: null,
        attempt_count: 1,
        attempted: true,
        auto_advance: false,
        automatic_tax: { enabled: false, liability: null, status: null },
        billing_reason: 'subscription_create',
        charge: chId,
        collection_method: 'charge_automatically',
        created,
        currency: 'eur',
        custom_fields: null,
        customer: custId,
        customer_address: null,
        customer_email: details.email,
        customer_name: details.name,
        customer_phone: null,
        customer_shipping: null,
        customer_tax_exempt: 'none',
        customer_tax_ids: [],
        default_payment_method: null,
        default_source: null,
        default_tax_rates: [],
        description: null,
        discount: null,
        discounts: [],
        due_date: null,
        effective_at: paidAt,
        ending_balance: 0,
        footer: null,
        from_invoice: null,
        hosted_invoice_url: `https://invoice.stripe.com/i/acct_mock/${inId}`,
        invoice_pdf: `https://pay.stripe.com/invoice/acct_mock/${inId}/pdf`,
        issuer: { type: 'self' },
        last_finalization_error: null,
        latest_revision: null,
        lines: {
          object: 'list',
          data: [
            {
              id: liId,
              object: 'line_item',
              amount: plan.price,
              amount_excluding_tax: plan.price,
              currency: 'eur',
              description: `${plan.name} plan — ${plan.interval}ly`,
              discount_amounts: [],
              discountable: true,
              discounts: [],
              invoice: inId,
              livemode: false,
              metadata: {},
              period: { end: periodEnd, start: periodStart },
              plan: {
                id: priceId,
                object: 'plan',
                active: true,
                amount: plan.price,
                currency: 'eur',
                interval: plan.interval,
                interval_count: 1,
                livemode: false,
                metadata: {},
                nickname: plan.name,
                product: prodId,
              },
              price: {
                id: priceId,
                object: 'price',
                active: true,
                billing_scheme: 'per_unit',
                currency: 'eur',
                livemode: false,
                metadata: {},
                nickname: plan.name,
                product: prodId,
                recurring: { interval: plan.interval, interval_count: 1, usage_type: 'licensed' },
                type: 'recurring',
                unit_amount: plan.price,
                unit_amount_decimal: String(plan.price),
              },
              proration: false,
              proration_details: { credited_items: null },
              quantity: 1,
              subscription: subId,
              subscription_item: sid('si', seed),
              tax_amounts: [],
              tax_rates: [],
              type: 'subscription',
              unit_amount_excluding_tax: String(plan.price),
            },
          ],
          has_more: false,
          total_count: 1,
          url: `/v1/invoices/${inId}/lines`,
        },
        livemode: false,
        metadata: {},
        next_payment_attempt: null,
        number: `NDL-${inId.slice(-8).toUpperCase()}`,
        on_behalf_of: null,
        paid: true,
        paid_out_of_band: false,
        payment_intent: piId,
        payment_settings: {
          default_mandate: null,
          payment_method_options: null,
          payment_method_types: null,
        },
        period_end: periodEnd,
        period_start: periodStart,
        post_payment_credit_notes_amount: 0,
        pre_payment_credit_notes_amount: 0,
        quote: null,
        receipt_number: null,
        rendering: null,
        shipping_cost: null,
        shipping_details: null,
        starting_balance: 0,
        statement_descriptor: null,
        status,
        status_transitions: {
          finalized_at: created + 1,
          marked_uncollectible_at: null,
          paid_at: paidAt,
          voided_at: null,
        },
        subscription: subId,
        subscription_details: { metadata: {} },
        subtotal: plan.price,
        subtotal_excluding_tax: plan.price,
        tax: null,
        test_clock: null,
        total: plan.price,
        total_discount_amounts: [],
        total_excluding_tax: plan.price,
        total_tax_amounts: [],
        transfer_data: null,
        webhooks_delivered_at: created + 5,
      });
    }
  }

  allInvoices.sort((a, b) => b.created - a.created);
  const page = paginate(allInvoices, limit, startingAfter, endingBefore);
  return makeList('/v1/invoices', page);
}

function generateInvoiceById(invoiceId) {
  // Look up by scanning; for a real use-case the invoiceId encodes enough to reconstruct
  const tl = getTimeline();
  for (let i = tl.T; i >= 0; i--) {
    const day = tl.days[i];
    for (let j = 0; j < day.newSubs; j++) {
      const seed = `sub:${day.date}:${j}`;
      if (sid('in', seed) === invoiceId) {
        const result = generateInvoices({ limit: '1' });
        const found = result.data.find((inv) => inv.id === invoiceId);
        return found || null;
      }
    }
  }
  return null;
}

module.exports = {
  generateBalance,
  generateBalanceTransactions,
  generateCharges,
  generateChargeById,
  generateCustomers,
  generateCustomerById,
  generateSubscriptions,
  generateInvoices,
  generateInvoiceById,
};
