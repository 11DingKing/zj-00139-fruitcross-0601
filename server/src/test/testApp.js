import express from 'express';
import cors from 'cors';

import authRoutes from '../routes/auth.js';
import batchRoutes from '../routes/batches.js';
import orderRoutes from '../routes/orders.js';
import statsRoutes from '../routes/stats.js';
import auctionRoutes from '../routes/auctions.js';
import pickupRoutes from '../routes/pickup.js';
import settlementRoutes from '../routes/settlements.js';

const createTestApp = () => {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use('/api/auth', authRoutes);
  app.use('/api/batches', batchRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/auctions', auctionRoutes);
  app.use('/api/pickup', pickupRoutes);
  app.use('/api/settlements', settlementRoutes);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', message: '测试服务器运行正常' });
  });

  app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: '服务器内部错误' });
  });

  return app;
};

export default createTestApp;
