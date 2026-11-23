const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const mockRoutes = require('./routes/mock');
const realRoutes = require('./routes/real');
const stripeRoutes = require('./routes/stripe');

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api/v1', routes);
app.use('/api/mock', mockRoutes);
app.use('/api/mock/stripe', stripeRoutes);
app.use('/api/real', realRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
