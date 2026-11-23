// Mock Stripe API routes.
// Base path: /api/mock/stripe
// All endpoints return responses that match the Stripe API reference (2024-06-20).

const express = require('express');
const router = express.Router();
const mockAuth = require('../middleware/mockAuth');
const stripe = require('../mock/generators/stripe');

router.use(mockAuth);

// ── Stripe-style error helper ────────────────────────────────────────────────

function stripeNotFound(res, type, id) {
  return res.status(404).json({
    error: {
      code: 'resource_missing',
      doc_url: 'https://stripe.com/docs/error-codes/resource-missing',
      message: `No such ${type}: '${id}'`,
      param: 'id',
      request_log_url: null,
      type: 'invalid_request_error',
    },
  });
}

// ── GET /v1/balance ──────────────────────────────────────────────────────────

router.get('/v1/balance', (req, res) => {
  res.json(stripe.generateBalance());
});

// ── GET /v1/balance_transactions ─────────────────────────────────────────────
// Supported params:
//   created[gte], created[lte]  — Unix timestamp filters
//   type                         — charge | payment | refund | payout
//   limit                        — 1–100 (default 10)
//   starting_after               — cursor (txn ID)
//   ending_before                — cursor (txn ID)

router.get('/v1/balance_transactions', (req, res) => {
  res.json(stripe.generateBalanceTransactions(req.query));
});

// ── GET /v1/charges ──────────────────────────────────────────────────────────
// Supported params:
//   created[gte], created[lte]
//   customer
//   limit, starting_after, ending_before

router.get('/v1/charges', (req, res) => {
  res.json(stripe.generateCharges(req.query));
});

router.get('/v1/charges/:id', (req, res) => {
  const ch = stripe.generateChargeById(req.params.id);
  if (!ch) return stripeNotFound(res, 'charge', req.params.id);
  res.json(ch);
});

// ── GET /v1/customers ────────────────────────────────────────────────────────
// Supported params:
//   created[gte], created[lte]
//   limit, starting_after, ending_before

router.get('/v1/customers', (req, res) => {
  res.json(stripe.generateCustomers(req.query));
});

router.get('/v1/customers/:id', (req, res) => {
  const cust = stripe.generateCustomerById(req.params.id);
  if (!cust) return stripeNotFound(res, 'customer', req.params.id);
  res.json(cust);
});

// ── GET /v1/subscriptions ────────────────────────────────────────────────────
// Supported params:
//   status        — active | trialing | past_due | canceled | all (default: active)
//   customer
//   created[gte], created[lte]
//   limit, starting_after, ending_before

router.get('/v1/subscriptions', (req, res) => {
  res.json(stripe.generateSubscriptions(req.query));
});

// ── GET /v1/invoices ─────────────────────────────────────────────────────────
// Supported params:
//   created[gte], created[lte]
//   customer
//   status        — draft | open | paid | uncollectible | void
//   limit, starting_after, ending_before

router.get('/v1/invoices', (req, res) => {
  res.json(stripe.generateInvoices(req.query));
});

router.get('/v1/invoices/:id', (req, res) => {
  const inv = stripe.generateInvoiceById(req.params.id);
  if (!inv) return stripeNotFound(res, 'invoice', req.params.id);
  res.json(inv);
});

module.exports = router;
