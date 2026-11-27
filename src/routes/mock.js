const express = require('express');
const router = express.Router();
const mockAuth = require('../middleware/mockAuth');
const { parseParams, applySimulate } = require('../mock/simulate');
const users = require('../mock/generators/users');
const revenue = require('../mock/generators/revenue');
const content = require('../mock/generators/content');
const cms = require('../mock/generators/cms');
const overview = require('../mock/generators/overview');
const usersTable = require('../mock/generators/usersTable');
const orders = require('../mock/generators/orders');

router.use(mockAuth);

function makeHandler(generator) {
  return async (req, res) => {
    const params = parseParams(req, res);
    if (!params) return;
    const { range, site, simulate } = params;
    const done = await applySimulate(simulate, res);
    if (done) return;
    res.json(generator.generate(range, site, simulate));
  };
}

router.get('/v2/stats/users', makeHandler(users));
router.get('/v2/stats/revenue', makeHandler(revenue));
router.get('/v2/stats/content', makeHandler(content));
router.get('/v2/stats/cms', makeHandler(cms));
router.get('/v2/stats/overview', makeHandler(overview));
router.get('/v2/stats/users-table', makeHandler(usersTable));
router.get('/v2/stats/orders', makeHandler(orders));

module.exports = router;
