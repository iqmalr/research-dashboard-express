module.exports = function mockAuth(req, res, next) {
  if (process.env.ALLOW_MOCK_SOURCES !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  const auth = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!process.env.MOCK_API_KEY || token !== process.env.MOCK_API_KEY) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
};
