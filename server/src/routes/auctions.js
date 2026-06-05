import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import {
  startAuction,
  endAuction,
  placeBid,
  getAuctionQueue,
  settleAuction,
  confirmAuctionOrder,
  getAuctionBatches,
  getStallAuctionBids,
  checkAndUpdateAuctionStatus
} from '../utils/auction.js';
import { getCreditStats, getCreditHistory } from '../utils/creditScore.js';

const router = express.Router();

router.get('/batches', authMiddleware, async (req, res) => {
  try {
    const batches = await getAuctionBatches(req.user.role, req.user.id);
    res.json(batches);
  } catch (err) {
    console.error('获取拍卖批次失败:', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
});

router.get('/stall/bids', authMiddleware, requireRole('stall'), async (req, res) => {
  try {
    const bids = await getStallAuctionBids(req.user.id);
    res.json(bids);
  } catch (err) {
    console.error('获取档口出价记录失败:', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
});

router.post('/batches/:id/start', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const { duration_minutes, min_bid_price } = req.body;

    if (!duration_minutes || duration_minutes < 1) {
      return res.status(400).json({ error: '请提供有效的拍卖时长（分钟）' });
    }

    const batch = await startAuction(id, req.user.id, duration_minutes, min_bid_price);
    res.json(batch);
  } catch (err) {
    console.error('开启拍卖失败:', err);
    res.status(400).json({ error: err.message || '开启拍卖失败' });
  }
});

router.post('/batches/:id/end', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const result = await endAuction(id, req.user.id);
    res.json(result);
  } catch (err) {
    console.error('结束拍卖失败:', err);
    res.status(400).json({ error: err.message || '结束拍卖失败' });
  }
});

router.get('/batches/:id/queue', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const queueData = await getAuctionQueue(id, req.user.id);
    res.json(queueData);
  } catch (err) {
    console.error('获取拍卖队列失败:', err);
    res.status(400).json({ error: err.message || '获取拍卖队列失败' });
  }
});

router.post('/batches/:id/settle', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const result = await settleAuction(id, req.user.id);
    res.json(result);
  } catch (err) {
    console.error('结算拍卖失败:', err);
    res.status(400).json({ error: err.message || '结算拍卖失败' });
  }
});

router.post('/bid', authMiddleware, requireRole('stall'), async (req, res) => {
  try {
    const { batch_id, quantity, bid_price } = req.body;

    if (!batch_id || !quantity || !bid_price) {
      return res.status(400).json({ error: '缺少必要信息' });
    }

    if (quantity <= 0 || bid_price <= 0) {
      return res.status(400).json({ error: '数量和出价必须大于0' });
    }

    const order = await placeBid(batch_id, req.user.id, quantity, bid_price);
    res.status(201).json(order);
  } catch (err) {
    console.error('出价失败:', err);
    res.status(400).json({ error: err.message || '出价失败' });
  }
});

router.put('/orders/:id/confirm-win', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const order = await confirmAuctionOrder(id, req.user.id);
    res.json(order);
  } catch (err) {
    console.error('确认得标订单失败:', err);
    res.status(400).json({ error: err.message || '确认失败' });
  }
});

router.get('/credit', authMiddleware, async (req, res) => {
  try {
    const stats = await getCreditStats(req.user.id);
    res.json(stats);
  } catch (err) {
    console.error('获取信用分统计失败:', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
});

router.get('/credit/history', authMiddleware, async (req, res) => {
  try {
    const history = await getCreditHistory(req.user.id);
    res.json(history);
  } catch (err) {
    console.error('获取信用分历史失败:', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
});

router.post('/refresh-status', authMiddleware, async (req, res) => {
  try {
    const result = await checkAndUpdateAuctionStatus();
    res.json(result);
  } catch (err) {
    console.error('刷新拍卖状态失败:', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
});

export default router;
