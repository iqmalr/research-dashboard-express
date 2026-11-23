const VALID_RANGES = ['7d', '30d', '90d', '12m'];

function parseParams(req, res) {
  const range = req.query.range || '30d';
  if (!VALID_RANGES.includes(range)) {
    res.status(400).json({ error: `invalid range, valid values: ${VALID_RANGES.join(', ')}` });
    return null;
  }
  return {
    range,
    site: req.query.site || 'football-analytics',
    simulate: req.query.simulate || '',
  };
}

// Returns true if the response was already sent (caller must return).
// For simulate=slow, waits 8s then returns false so caller sends data normally.
// For simulate=timeout, sends nothing and drops the connection after 40s.
async function applySimulate(simulate, res) {
  if (simulate === '401') { res.status(401).json({ error: 'unauthorized' }); return true; }
  if (simulate === '500') { res.status(500).json({ error: 'internal server error' }); return true; }
  if (simulate === 'rate_limit') { res.status(429).json({ error: 'too many requests' }); return true; }
  if (simulate === 'timeout') { setTimeout(() => res.destroy(), 40000); return true; }
  if (simulate === 'slow') { await new Promise((r) => setTimeout(r, 8000)); }
  return false;
}

module.exports = { parseParams, applySimulate };
