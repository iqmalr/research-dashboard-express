const express = require('express');
const router = express.Router();
const { getUsers } = require('../controllers/real/users');
const { getRevenue } = require('../controllers/real/revenue');
const { getContent } = require('../controllers/real/content');
const { getCms } = require('../controllers/real/cms');

// Real data from Supabase — no auth required (service role key is server-side only)
router.get('/v2/stats/users', getUsers);
router.get('/v2/stats/revenue', getRevenue);
router.get('/v2/stats/content', getContent);
router.get('/v2/stats/cms', getCms);

module.exports = router;
